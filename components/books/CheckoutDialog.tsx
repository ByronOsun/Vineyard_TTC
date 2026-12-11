"use client";

import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import { faCartShopping, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { bookFormatOrder, formatLabels, formatPrice, type BookFormat } from "@/lib/content/books";
import type { BookContent as Book } from "@/lib/cms/types";
import { whatsappOrderHref } from "@/lib/orders/whatsapp";
import { HONEYPOT_FIELD } from "@/lib/contact/form-state";
import { placeOrder } from "@/lib/orders/actions";
import { initialOrderState, type OrderField, type OrderFormState } from "@/lib/orders/form-state";
import { CoverArt } from "./CoverArt";
import s from "./Books.module.css";

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "");

type Props = {
  book: Pick<Book, "slug" | "title" | "shortTitle" | "author" | "cover" | "coverAlt" | "formats">;
  token: string;
  initialKey: string;
};

/**
 * "Checkout" button and dialog: choose hardcopy or ebook, give contact (and delivery) details, and the order is
 * emailed to Vineyard, who reply to confirm the price, payment and delivery. No payment is taken online.
 */
export function CheckoutDialog({ book, token, initialKey }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<OrderFormState, FormData>(placeOrder, initialOrderState);
  const [idempotencyKey, setIdempotencyKey] = useState(initialKey);
  const available = bookFormatOrder.filter((f) => book.formats[f].available);
  const [format, setFormat] = useState<BookFormat>(available[0] ?? "hardcopy");
  const id = useId();
  const titleId = `${id}-title`;

  // A new order after a successful one gets a new idempotency key.
  useEffect(() => {
    if (state.status !== "success") return;
    const t = window.setTimeout(() => setIdempotencyKey(newKey()), 0);
    return () => window.clearTimeout(t);
  }, [state]);

  const values = state.status === "invalid" || state.status === "error" ? state.values : {};
  const errors = state.status === "invalid" ? (state.fieldErrors ?? {}) : {};
  const err = (f: OrderField) =>
    errors[f] ? (
      <p id={`${id}-${f}-error`} className={s.fieldError}>
        {errors[f]}
      </p>
    ) : null;
  const aria = (f: OrderField) => (errors[f] ? { "aria-invalid": true, "aria-describedby": `${id}-${f}-error` } : {});

  return (
    <>
      <button type="button" className={s.checkoutButton} onClick={() => dialogRef.current?.showModal()}>
        <Icon icon={faCartShopping} />
        Checkout
      </button>

      <dialog ref={dialogRef} className={s.dialog} aria-labelledby={titleId}>
        <div className={s.dialogHeader}>
          <span className={s.dialogCover}>
            <CoverArt book={book} sizes="52px" decorative />
          </span>
          <div>
            <h2 id={titleId} className={s.dialogTitle}>
              {book.title}
            </h2>
            {book.author ? <p className={s.dialogSub}>by {book.author}</p> : null}
          </div>
          <button type="button" className={s.dialogClose} aria-label="Close checkout" onClick={() => dialogRef.current?.close()}>
            <Icon icon={faXmark} />
          </button>
        </div>

        <div className={s.dialogBody}>
          {state.status === "success" ? (
            <>
              <p className={`${s.formMessage} ${s.formMessageSuccess}`} role="status">
                {state.message}
              </p>
              <button type="button" className={s.submit} onClick={() => dialogRef.current?.close()}>
                Done
              </button>
            </>
          ) : (
            <form action={action} noValidate>
              {state.status === "invalid" || state.status === "error" ? (
                <p className={`${s.formMessage} ${s.formMessageError}`} role="alert">
                  {state.message}
                </p>
              ) : null}

              <input type="hidden" name="slug" value={book.slug} />
              <fieldset className={s.formats}>
                <legend>Format</legend>
                {available.map((f) => (
                  <label key={f} className={s.formatOption}>
                    <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} />
                    <span className={s.formatName}>{formatLabels[f]}</span>
                    <span className={s.formatPrice}>{formatPrice(book.formats[f].price)}</span>
                  </label>
                ))}
              </fieldset>
              {err("format")}

              {format === "hardcopy" ? (
                <label className={s.field}>
                  <span className={s.fieldLabel}>Quantity</span>
                  <input className={s.input} type="number" name="quantity" min={1} max={50} defaultValue={values.quantity ?? "1"} {...aria("quantity")} />
                  {err("quantity")}
                </label>
              ) : (
                <input type="hidden" name="quantity" value="1" />
              )}

              <label className={s.field}>
                <span className={s.fieldLabel}>Full name</span>
                <input className={s.input} name="name" autoComplete="name" required defaultValue={values.name} {...aria("name")} />
                {err("name")}
              </label>
              <div className={s.fieldRow}>
                <label className={s.field}>
                  <span className={s.fieldLabel}>Email</span>
                  <input className={s.input} type="email" name="email" autoComplete="email" required defaultValue={values.email} {...aria("email")} />
                  {err("email")}
                </label>
                <label className={s.field}>
                  <span className={s.fieldLabel}>Phone</span>
                  <input className={s.input} type="tel" name="phone" autoComplete="tel" required defaultValue={values.phone} {...aria("phone")} />
                  {err("phone")}
                </label>
              </div>
              {format === "hardcopy" ? (
                <label className={s.field}>
                  <span className={s.fieldLabel}>Delivery address</span>
                  <textarea className={s.input} name="address" rows={3} autoComplete="street-address" required defaultValue={values.address} {...aria("address")} />
                  {err("address")}
                </label>
              ) : null}
              <label className={s.field}>
                <span className={s.fieldLabel}>Notes (optional)</span>
                <textarea className={s.input} name="notes" rows={2} defaultValue={values.notes} {...aria("notes")} />
                {err("notes")}
              </label>

              {/* Spam protection (invisible to people): honeypot, signed form token, idempotency key. */}
              <div className="visually-hidden" aria-hidden="true">
                <label>
                  Leave this empty
                  <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
                </label>
              </div>
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

              <div className={s.dialogActions}>
                <button type="submit" className={s.submit} disabled={pending}>
                  {pending ? "Sending…" : "Place order"}
                </button>
                <a className={s.whatsappLink} href={whatsappOrderHref(book.title, format)} target="_blank" rel="noopener noreferrer">
                  <Icon icon={faWhatsapp} /> Order on WhatsApp
                </a>
              </div>
              <p className={s.note}>No payment is taken here. We will contact you to confirm the price, payment and delivery.</p>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}

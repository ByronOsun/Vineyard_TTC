"use client";

import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { href as safeHref } from "@/lib/cms/schemas";
import type { MediaOption } from "./ImagePicker";

/**
 * The rich text editor (Tiptap) for articles and long descriptions. It offers only what the public site renders
 * (components/cms/RichDocument.tsx): paragraphs, headings, lists, quotes, bold/italic/underline, links, alignment and
 * images from the media library. Pasted content is reduced to the same; the server cleans it again on save.
 */
export function RichTextEditor({ value, onChange, media, label }: { value: JSONContent | null; onChange: (doc: JSONContent) => void; media: MediaOption[]; label: string }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: false,
          protocols: ["mailto", "tel"],
          isAllowedUri: (url) => safeHref.safeParse(url).success,
          HTMLAttributes: { rel: null, target: null },
        },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right", "justify"] }),
      Image.configure({ inline: false, allowBase64: false }),
    ],
    content: value ?? { type: "doc", content: [{ type: "paragraph" }] },
    editorProps: { attributes: { "aria-label": label, class: "rich-editor-content" } },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  });

  return (
    <div className="rich-editor overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-[#1d36b8]">
      {editor ? <Toolbar editor={editor} media={media} /> : <div className="h-10 border-b border-slate-200 bg-slate-50" />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Sep() {
  return <span className="mx-1 h-5 w-px bg-slate-300" aria-hidden />;
}

function Toolbar({ editor, media }: { editor: Editor; media: MediaOption[] }) {
  const [picking, setPicking] = useState(false);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      link: e.isActive("link"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      h4: e.isActive("heading", { level: 4 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
      justify: e.isActive({ textAlign: "justify" }),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  const setLink = () => {
    const current = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link address (/page, https://…, mailto: or tel:). Leave empty to remove the link.", current ?? "");
    if (url === null) return;
    if (!url.trim()) return void chain().extendMarkRange("link").unsetLink().run();
    if (!safeHref.safeParse(url.trim()).success) return void window.alert("Use /page, https://…, mailto: or tel:");
    chain().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  const b = (active: boolean) =>
    `rounded px-2 py-1 text-[13px] font-semibold ${active ? "bg-[#1d36b8] text-white" : "text-slate-700 hover:bg-slate-200"} disabled:opacity-40`;

  return (
    <div className="border-b border-slate-200 bg-slate-50">
      {/* Pressing a button must not take the focus (and the selection) away from the text being edited. */}
      <div className="flex flex-wrap items-center gap-1 p-1.5" role="toolbar" aria-label="Formatting" onMouseDown={(e) => e.preventDefault()}>
        <button type="button" className={b(s.bold)} aria-pressed={s.bold} onClick={() => chain().toggleBold().run()} title="Bold">
          B
        </button>
        <button type="button" className={`${b(s.italic)} italic`} aria-pressed={s.italic} onClick={() => chain().toggleItalic().run()} title="Italic">
          I
        </button>
        <button type="button" className={`${b(s.underline)} underline`} aria-pressed={s.underline} onClick={() => chain().toggleUnderline().run()} title="Underline">
          U
        </button>
        <button type="button" className={b(s.link)} aria-pressed={s.link} onClick={setLink} title="Link">
          Link
        </button>
        <Sep />
        <button type="button" className={b(!s.h2 && !s.h3 && !s.h4)} onClick={() => chain().setParagraph().run()} title="Normal text">
          Text
        </button>
        {([2, 3, 4] as const).map((level) => (
          <button key={level} type="button" className={b(s[`h${level}`])} aria-pressed={s[`h${level}`]} onClick={() => chain().toggleHeading({ level }).run()} title={`Heading ${level}`}>
            H{level}
          </button>
        ))}
        <Sep />
        <button type="button" className={b(s.bullet)} aria-pressed={s.bullet} onClick={() => chain().toggleBulletList().run()} title="Bullet list">
          • List
        </button>
        <button type="button" className={b(s.ordered)} aria-pressed={s.ordered} onClick={() => chain().toggleOrderedList().run()} title="Numbered list">
          1. List
        </button>
        <button type="button" className={b(s.quote)} aria-pressed={s.quote} onClick={() => chain().toggleBlockquote().run()} title="Quote">
          “ Quote
        </button>
        <Sep />
        {(
          [
            ["left", "Left", !s.center && !s.right && !s.justify],
            ["center", "Centre", s.center],
            ["right", "Right", s.right],
            ["justify", "Justify", s.justify],
          ] as const
        ).map(([align, name, active]) => (
          <button key={align} type="button" className={b(active)} aria-pressed={active} onClick={() => chain().setTextAlign(align).run()} title={`Align ${name.toLowerCase()}`}>
            {name}
          </button>
        ))}
        <Sep />
        <button type="button" className={b(picking)} aria-expanded={picking} onClick={() => setPicking((v) => !v)} title="Insert an image">
          Image
        </button>
        <Sep />
        <button type="button" className={b(false)} disabled={!s.undo} onClick={() => chain().undo().run()} title="Undo">
          Undo
        </button>
        <button type="button" className={b(false)} disabled={!s.redo} onClick={() => chain().redo().run()} title="Redo">
          Redo
        </button>
      </div>
      {picking ? (
        <div className="grid max-h-64 grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2 overflow-y-auto border-t border-slate-200 p-2">
          {media.map((m) => (
            <button
              key={m.id}
              type="button"
              className="rounded border border-slate-200 bg-white p-1 text-left hover:border-[#1d36b8]"
              onClick={() => {
                chain().setImage({ src: m.url, alt: m.alt }).run();
                setPicking(false);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnails */}
              <img src={m.url} alt="" className="h-16 w-full object-contain" />
              <span className="block truncate text-[11px] text-slate-600">{m.filename}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

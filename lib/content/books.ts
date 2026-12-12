import type { ImageKey } from "@/lib/images";

/**
 * Publications catalogue (/publications and /publications/[slug]).
 *
 * Book overviews are the owner's text, verbatim. Endorsements and taglines on covers are copied from the
 * cover photos. Prices and excerpts are left empty until supplied: the pages show "Price on request".
 *
 * To add a book: add an entry below (its position is its order in the catalogue and in the "incoming call"
 * sequence). A cover photo is optional: without one, a typographic cover is drawn (components/books/CoverArt).
 */

export type BookFormat = "hardcopy" | "ebook";

/** The book's overview, shown page by page in the flip book and summarised on the page. */
export type BookOverview = {
  /** Heading of the overview ("The Ministry Behind the Welcome"). */
  heading: string;
  /** Opening story. */
  intro: readonly string[];
  /** Line introducing the list ("Among the lessons explored are:"). */
  topicsLead: string;
  topics: readonly string[];
  /** Who the book is for, and its argument. */
  outro: readonly string[];
  /** Closing lines, set in bold. */
  closing: readonly string[];
};

export type Book = {
  slug: string;
  title: string;
  /** Short name for big headlines ("… is here") and the call mockup. */
  shortTitle: string;
  /** Null while not confirmed: no byline is shown. */
  author: string | null;
  /** Cover photo, or null for a typographic cover. */
  cover: ImageKey | null;
  coverAlt: string;
  /** One-line description: shown when the "call" is answered and on catalogue cards. */
  tagline: string;
  /** The big quote on the book page: `lead` bold, `body` regular, `emphasis` in blue capitals. */
  quote: { lead: string; body: string; emphasis: string; by: string; role: string };
  overview: BookOverview;
  /** Excerpt paragraphs from the book itself. Empty hides the excerpt section. */
  excerpt: readonly string[];
  /** Formats offered and their price in KES (null: "Price on request"). */
  formats: Readonly<Record<BookFormat, { available: boolean; price: number | null }>>;
  /** The book's Amazon product page (exact URL as supplied by the owner). When set, "Order your copy" and
   * "Checkout" open it in a new tab; null keeps the site's own order form. */
  amazonUrl: string | null;
};

export const CURRENCY = "KES";

export const formatLabels: Record<BookFormat, string> = { hardcopy: "Hardcopy", ebook: "Ebook" };

/**
 * Display order of the formats. Always use this list rather than the keys of a `formats` object: the database
 * (jsonb) does not keep key order, and the first available format is the checkout's default.
 */
export const bookFormatOrder: readonly BookFormat[] = ["hardcopy", "ebook"];

const bothFormats = { hardcopy: { available: true, price: null }, ebook: { available: true, price: null } } as const;

export const books: readonly Book[] = [
  {
    slug: "the-psychology-of-administrative-science",
    title: "The Psychology of Administrative Science: Mind Power at Work",
    shortTitle: "Mind Power",
    author: null,
    cover: null,
    coverAlt: "Cover of The Psychology of Administrative Science: Mind Power at Work",
    tagline: "Institutions are not sustained by systems alone, but by the people who give those systems life.",
    quote: {
      lead: "Systems may organise an institution,",
      body: "but it is human understanding that gives those systems",
      emphasis: "purpose.",
      by: "The Psychology of Administrative Science",
      role: "From the book",
    },
    overview: {
      heading: "Mind Power at Work",
      intro: [
        "There once stood an institution whose reputation for excellence extended far beyond its walls. Its systems were efficient, its records meticulously maintained, its meetings orderly, and its objectives seemingly attainable. Yet, beneath this admirable administrative architecture lay an often-overlooked reality: institutions are not sustained by systems alone, but by the people who give those systems life.",
        "At the centre of this institution was an administrator who gradually discovered that managing an office was considerably more intricate than managing files, schedules, correspondence, and procedures. Every instruction had a psychological dimension; every disagreement concealed an interplay of personalities, interests, and emotions; and every decision had the potential to influence the morale and disposition of an entire workforce.",
        "One day, the administrator posed a rather fundamental question: What makes an institution truly efficient? Is it the sophistication of its systems, the competence of its personnel, or the administrator's ability to understand the human beings behind the organisational machinery?",
        "That question marked the beginning of a profound intellectual discovery.",
        "The administrator came to appreciate that communication was not merely the transmission of information, but an exercise in understanding human perception. Motivation was not simply an incentive, but an intricate interaction between individual aspirations and organisational expectations. Leadership was not necessarily a function of authority, but the ability to influence behaviour, inspire confidence, and cultivate collective responsibility.",
        "More importantly, the administrator discovered that emotional intelligence was indispensable in navigating the complexities of human relations. The ability to discern unspoken concerns, manage interpersonal tensions, appreciate individual differences, and respond with measured judgement often determined whether an organisation flourished or descended into institutional dysfunction.",
        "Through experience, the administrator learned that conflict was not always an indication of organisational failure, that productivity could not be divorced from psychological well-being, and that institutional culture was often a reflection of the attitudes and behavioural dispositions of those entrusted with its administration.",
        "This book takes the reader through that intellectual journey, exploring the intersection of psychology and administrative science. It examines how human behaviour, personality, motivation, emotional intelligence, and interpersonal dynamics influence administrative efficacy, institutional governance, and organisational advancement.",
      ],
      topicsLead: "Among the questions explored are:",
      topics: [
        "How does an understanding of human psychology transform communication and administrative leadership?",
        "Why is emotional intelligence an indispensable competency in contemporary administrative practice?",
        "How do personality differences, motivation, and individual behavioural dispositions shape workplace dynamics?",
        "How can administrators navigate conflict, psychological pressure, and competing organisational interests?",
        "In what ways can administrative professionals influence institutional culture, productivity, and strategic decision-making?",
      ],
      outro: [
        "Whether you are an administrative practitioner, human resource professional, organisational manager, executive assistant, or student of psychology, this book invites you to look beyond the visible mechanics of administration and interrogate the human psychology that sustains them.",
      ],
      closing: [
        "For, ultimately, the greatest administrative challenge is not necessarily the management of an office, but the understanding of the people who inhabit it. Systems may organise an institution, but it is human understanding that gives those systems purpose.",
      ],
    },
    excerpt: [],
    formats: bothFormats,
    amazonUrl:
      "https://www.amazon.com.mx/Psychology-Administrative-Science-power-English-ebook/dp/B0HPY3YTVL/ref=mp_s_a_1_1?crid=60SDQTC8NUUJ&dib=eyJ2IjoiMSJ9.yEsIGeS1o0dEzypbbYMzuQ.8blHDxpsz77iLNPbcias6UiKU8_539xt8exA_HA7hgE&dib_tag=se&keywords=the+administrative+by+susan+daisy+muga&qid=1796976859&s=books&sprefix=the+administrative+by+susan+daisy+muga%2Cbooks%2C561&sr=1-1",
  },
  {
    slug: "ushering-bible-basics-on-serving-as-an-usher",
    title: "Bible Basics on Serving as an Usher in the Church",
    shortTitle: "Ushering",
    author: "Susan Daisy Muga",
    cover: "publication4",
    coverAlt: "Cover of Ushering: Bible Basics on Serving as an Usher in the Church by Susan Daisy Muga",
    tagline: "The ministry behind the welcome. The book every church usher has been waiting for.",
    quote: {
      lead: "The sanctuary may be the destination,",
      body: "but the ministry often begins",
      emphasis: "at the door.",
      by: "Susan Daisy Muga",
      role: "Bible Basics on Serving as an Usher in the Church",
    },
    overview: {
      heading: "The Ministry Behind the Welcome",
      intro: [
        "There once stood a congregation whose doors opened every Sunday to receive worshippers from all walks of life. Some arrived with hearts overflowing with gratitude, others burdened by the uncertainties of life, while some walked in as strangers, uncertain of what awaited them within the sanctuary.",
        "At the entrance stood a team of individuals whose responsibility appeared rather ordinary: welcoming people, directing them to their seats, maintaining order, and assisting with the smooth progression of the service.",
        "To many, they were simply ushers. But one among them began to interrogate a rather profound question: Is ushering merely the management of congregational movement, or is it a ministry whose significance extends far beyond the sanctuary doors?",
        "That question opened an entirely different understanding of service.",
        "The individual discovered that throughout Scripture, the responsibility of attending to the house of God was neither incidental nor inconsequential. From the doorkeepers and porters entrusted with the affairs of the temple in the Old Testament to the disciples and the seven deacons of the early Church, service was consistently demonstrated as an essential component of spiritual order and ministerial responsibility.",
        "It became evident that ushering was not simply an organisational arrangement, but an expression of the ministry of helps: a calling that demands humility, faithfulness, discernment, dependability, and an appreciation of the spiritual significance of seemingly ordinary assignments.",
        "The usher soon realised that a warm welcome could influence a visitor's first impression of a congregation; a timely intervention could prevent unnecessary disruption; a compassionate disposition could reassure someone experiencing personal difficulties; and an act of faithfulness, however inconspicuous, could contribute to the effective administration of God's house.",
        "But the ministry also demanded discipline. An usher had to learn when to speak and when silence was more prudent, how to exercise authority without arrogance, how to maintain order without compromising compassion, and how to remain dependable even when service attracted neither recognition nor applause.",
        "Drawing on these biblical foundations and the practical realities of church ministry, this book invites the reader to reconsider the place of ushering within the broader architecture of Christian service.",
      ],
      topicsLead: "Among the lessons explored are:",
      topics: [
        "The biblical foundations of ushering, tracing its historical and scriptural significance from the Old Testament to the early Church.",
        "The spiritual qualifications, character, and dispositions required of an effective usher.",
        "The four fundamental responsibilities of ushering: assisting the pastor, welcoming and receiving congregants, maintaining order, and receiving offerings.",
        "The art of welcoming, accommodating, seating, and attending to visitors and established members of the congregation.",
        "The indispensable virtues of confidentiality, restraint of the tongue, faithfulness, dependability, forgiveness, and humility.",
        "The responsibilities of an usher before, during, and after a worship service, including personal grooming, appropriate attire, and ministerial preparedness.",
        "The practical principles, do's and don'ts, and self-assessment tools necessary for cultivating an effective ushering ministry.",
      ],
      outro: [
        "Whether you are an aspiring usher, an experienced church minister, a ministry coordinator, or someone entrusted with establishing an ushering department, this book offers a scripturally grounded and practically informed framework for understanding the ministry.",
        "For, ultimately, the significance of ushering is not measured by the number of people ushered into a sanctuary, but by the disposition, faithfulness, and spirit of service with which the responsibility is discharged.",
      ],
      closing: ["The sanctuary may be the destination, but the ministry often begins at the door."],
    },
    excerpt: [],
    formats: bothFormats,
    amazonUrl:
      "https://www.amazon.com.mx/Bible-Basics-Serving-Usher-Church/dp/B0HQ72Q58V/ref=mp_s_a_1_1?crid=ATI789VUM5DF&dib=eyJ2IjoiMSJ9.V1U8trmSyWCxiYgwLdLlllxOBszuyte7NFdEgueFvdE.besmqEbJRtCFik0MmDKEqOZnfkKPtk_FkjOA_99SWAs&dib_tag=se&keywords=the+usher+by+susan+daisy+muga&qid=1796976762&s=books&sprefix=the+usher+by+susan+daisy+muga%2Cbooks%2C521&sr=1-1&ufe=app_do%3Aamzn1.fos.8a90e69c-45ea-4ce4-8795-da8fd1ef78a6",
  },
  {
    slug: "the-biological-father-wound",
    title: "The Biological Father Wound",
    shortTitle: "Father Wound",
    author: "Susan Daisy Muga",
    cover: "publication2",
    coverAlt: "Cover of The Biological Father Wound by Susan Daisy Muga",
    tagline: "The unspoken wound behind many stories. A must read for all teenagers and adults.",
    quote: {
      lead: "This book has brought out very well",
      body: "the unappreciated problem of the Biological Father Wound. With this wound it is difficult to answer the question,",
      emphasis: "“Who am I?”",
      by: "Dr. Peter R. Oduor",
      role: "Senior Lecturer, Egerton University",
    },
    overview: {
      heading: "The Unspoken Wound Behind Many Stories",
      intro: [
        "There once lived a child who had everything society considered necessary for a good upbringing. There was food on the table, an education to pursue, a family to belong to, and people who celebrated every milestone. Yet, beneath the apparent completeness of this childhood was an unanswered question: Who is my father, and why was he never there?",
        "As the child grew older, the question assumed different dimensions. Sometimes it manifested in the search for identity, sometimes in the complexities of interpersonal relationships, and at other times in an inexplicable longing for affirmation, belonging, and acceptance. Those around the child saw an individual who appeared to be doing perfectly well, but few understood the psychological implications of an absence that had never been adequately acknowledged.",
        "It was a peculiar paradox: one could be surrounded by love and still struggle with the absence of a particular kind of belonging.",
        "This is the reality that The Biological Father Wound seeks to interrogate.",
        "Through an intimate account of personal experiences, counselling encounters, psychological research, and biblical reflections, the author explores the often-overlooked consequences of paternal absence and the intricate ways in which biological heritage, parental relationships, and childhood experiences shape an individual's sense of identity.",
        "The author herself understands this experience intimately. Disowned by her biological father before birth, she navigated the complexities of growing up with a biological father and a social father, while her grandmother played a defining role in her upbringing. Her story, alongside the experiences of families and individuals encountered through counselling, offers a compelling examination of the realities faced by children growing up with fractured paternal relationships.",
        "The narrative also presents a contrasting account of a child raised by a present and loving father, illustrating the significance of intentional fatherhood.",
        "The book takes the reader beyond the conventional understanding of fatherhood, examining the psychological, relational, spiritual, and generational implications of parental absence.",
      ],
      topicsLead: "Among the profound questions and subjects explored are:",
      topics: [
        "How does biological heritage influence an individual's identity, self-perception, and sense of belonging? Can it become either a source of affirmation or an enduring burden?",
        "What behavioural, emotional, and relational indicators may reveal the biological father wound in children, adolescents, and adults?",
        "What roles do biological mothers, stepmothers, grandparents, and the first transfer figure play in shaping a child's psychological and relational development?",
        "How can individuals confront unresolved parental grievances, embrace forgiveness, and begin the process of emotional restoration?",
        "How can fathers confront the consequences of their past decisions, assume responsibility, and become intentional participants in their children's lives?",
        "Why are love, affirmation, assurance, and a dignifying identity indispensable in nurturing a child's sense of worth?",
        "How can blended families and adoptive households navigate the complexities of belonging, parental identity, and familial relationships?",
        "How can parents cultivate respectful, responsible, and resourceful children amid the increasingly complex influences of the internet, social media, contemporary music, substance abuse, and pornography?",
      ],
      outro: [
        "Whether you are a parent, grandparent, father, teenager, young adult, pastor, counsellor, health professional, or social worker, this book invites you to interrogate an experience that is frequently concealed beneath the outward appearances of otherwise functional families.",
        "Written from a Christian perspective and enriched with practical guidance, it challenges families, churches, and communities to reconsider their understanding of fatherhood, parental responsibility, and the long-term implications of childhood experiences.",
        "For, ultimately, fatherhood is not exhausted by biological contribution, nor is parenthood adequately measured by the provision of material necessities. It demands presence, affirmation, responsibility, and an enduring commitment to the psychological and emotional development of a child.",
      ],
      closing: [
        "A child may eventually outgrow the circumstances of their childhood, but the questions left unanswered can follow them into adulthood. Sometimes, the most consequential wounds are those that society never learns to recognise.",
      ],
    },
    excerpt: [],
    formats: bothFormats,
    amazonUrl:
      "https://www.amazon.com.mx/Biological-Father-Wound-Fatherlessness-Responsible/dp/B0HQ4XB3T9/ref=mp_s_a_1_3?dib=eyJ2IjoiMSJ9.DXaHAyLNp5vqFUprKCNlYwEoTKigsor0tCAvp-bUYv8YJw407gdXsqJx7WraYNwmpxINQlWaHS3GbPWEZDimaMy_XL6JyVmwS60bVcwPVXvp2LeEzqgKecvw6yXTNi7eA2Vx0mTythlzk7MqnqFgEHJs8WnSTGLXOdke7j4lx644dvZSvpPG6WKwWCI3oiMpPuoE8bzrNyw5edf1jzCqgw.MevPJax4AVm_U4lF12VnyWhicvwfR4YGHRnmNtQlLTQ&dib_tag=se&qid=1796976663&refinements=p_27%3AMuGo+MuGo&s=books&sr=1-3&ufe=app_do%3Aamzn1.fos.8a90e69c-45ea-4ce4-8795-da8fd1ef78a6",
  },
  {
    slug: "the-inspired-and-indispensable-secretary",
    title: "The Inspired & Indispensable Secretary",
    shortTitle: "The Secretary",
    author: "Susan Daisy Muga",
    cover: "publication3",
    coverAlt: "Cover of The Inspired & Indispensable Secretary by Susan Daisy Muga",
    tagline: "From occupying an office to becoming an institution's most valuable asset.",
    quote: {
      lead: "You are either inspired or expired.",
      body: "The distinction lies not in the position you occupy, but in the professional disposition with which you occupy it.",
      emphasis: "Choose to be inspired.",
      by: "Susan Daisy Muga",
      role: "The Inspired & Indispensable Secretary",
    },
    overview: {
      heading: "From Occupying an Office to Becoming an Institution's Most Valuable Asset",
      intro: [
        "There once worked a secretary in an organisation whose daily operations depended, in ways hardly acknowledged, on the efficiency of the administrative office. Meetings were scheduled, correspondence processed, records maintained, visitors received, and executives supported. Yet, despite being at the centre of the organisation's operational machinery, the secretary was often regarded as little more than a subordinate, receptionist, or gatekeeper.",
        "One day, a rather uncomfortable question emerged: Is a secretary merely someone who performs assigned administrative routines, or is the secretary an indispensable professional whose intellectual capacity, discretion, organisational competence, and strategic contribution influence the very efficacy of an institution?",
        "That question would fundamentally redefine the secretary's understanding of the profession.",
        "The journey began with an appreciation of its historical foundations. From the Latin secretarius, denoting an individual entrusted with confidential matters, the profession had evolved considerably, transcending its traditional association with correspondence and clerical responsibilities to embrace sophisticated administrative coordination, executive support, information management, and organisational decision-making.",
        "The secretary discovered that the profession had an equally fascinating social history, shaped by changing gender dynamics, the increasing participation of women, and the often-overlooked contributions of men who also served in secretarial capacities.",
        "But historical appreciation alone was insufficient. The real transformation demanded a deliberate investment in personal and professional development.",
        "The secretary began to understand that competence was not a destination but a continuous process of intellectual refinement. Further education, professional qualifications, technological adaptability, a winning attitude, and the willingness to transcend conventional expectations became indispensable instruments of professional advancement.",
        "More importantly, it became apparent that being indispensable was not about cultivating dependency or monopolising institutional knowledge. It was about developing a level of competence, reliability, discretion, initiative, and professional consistency that made one's contribution genuinely consequential.",
        "The secretary also confronted a prevailing institutional misconception: that administrative professionals should remain content with subordinate identities. Rather than internalising such perceptions, the individual recognised the importance of professional self-worth, ethical conduct, excellence, and the courage to redefine what the profession could become.",
        "This book takes the reader through that transformative journey, examining the historical evolution, contemporary realities, and future prospects of the secretarial profession.",
      ],
      topicsLead: "Among the fundamental lessons explored are:",
      topics: [
        "The historical evolution of the secretarial profession, from its Latin origins to the contemporary technology-driven administrative environment.",
        "The changing gender dynamics of the profession, including the historical entry of women and the contributions of male secretaries.",
        "The importance of continuous education, professional advancement, academic qualifications, and the acquisition of relevant degrees.",
        "The personal attributes, technical competencies, behavioural dispositions, and professional habits that distinguish an effective secretary from an exceptional one.",
        "The prevailing perceptions surrounding the profession and the need to reclaim its professional dignity, institutional relevance, and strategic significance.",
        "The actual demands of secretarial job descriptions, professional qualifications, and the responsibilities associated with contemporary administrative practice.",
        "The cultivation of consistency, discipline, initiative, discretion, and a winning professional attitude as foundations for sustained career advancement.",
      ],
      outro: [
        "Drawing on personal experiences, practical illustrations, and professional insights, Susan Daisy Muga presents a compelling account of a profession whose contribution is often more consequential than its recognition suggests.",
        "Whether you are a secretary, personal assistant, administrative assistant, office administrator, public relations officer, aspiring administrative professional, or an executive seeking to appreciate the people who sustain organisational operations, this book offers a framework for professional introspection and transformation.",
        "For, ultimately, professional indispensability is not conferred by a job title, nor is it established by the mere number of years spent occupying an office. It is cultivated through competence, character, intellectual curiosity, adaptability, and an unwavering commitment to excellence.",
      ],
      closing: [
        "You are either inspired or expired. The distinction lies not in the position you occupy, but in the professional disposition with which you occupy it.",
        "Choose to be inspired.",
      ],
    },
    excerpt: [],
    formats: bothFormats,
    amazonUrl:
      "https://www.amazon.com.mx/Inspired-Indispensable-Secretary-Secretarial-Profession/dp/B0HQ56KHHY/ref=mp_s_a_1_1?crid=SX4PUF1TCC8V&dib=eyJ2IjoiMSJ9.t1v6sL7iuWobUNwa1Q_rlQ.1AluwUjlQsWiTJpbWJR5H9A05lQ5fxyQfgu9-B49GtI&dib_tag=se&keywords=the+inspired+and+indispensable+secretary+by+susan+daisy+muga&qid=1796976810&s=books&sprefix=the+inspired+and+indispensable+secretsry+by+susan+daisy+muga%2Cbooks%2C515&sr=1-1&ufe=app_do%3Aamzn1.fos.8a90e69c-45ea-4ce4-8795-da8fd1ef78a6",
  },
];

export function getBook(slug: string): Book | undefined {
  return books.find((b) => b.slug === slug);
}

/** "KES 1,500", or "Price on request" while no price is set. */
export function formatPrice(price: number | null): string {
  return price === null ? "Price on request" : `${CURRENCY} ${price.toLocaleString("en-KE")}`;
}

export const publications = {
  title: "Publications",
  description: "Books from Vineyard Transformative Training & Counseling: read about each book and order a hardcopy or an ebook.",
  /** Small lines beside the headline on the catalogue page (the "New month. New energy." block). */
  notes: ["Read about each book.", "Order a hardcopy.", "Get the ebook."],
  /** Bottom-right line of the catalogue hero (the current book's author is shown above it, when known). */
  closingText: "Answer the call to read more and order your copy.",
} as const;

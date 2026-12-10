// Profile interests: the fixed list a member picks from (up to 5). Yair's list of 10.12.
// Keys are stored in profiles.interests and never change; labels and emoji can.
// Pure: no I/O, used on the server and in the browser.

export const MAX_INTERESTS = 5;

type Interest = { key: string; he: string; en: string; emoji: string };
type Category = { key: string; he: string; en: string; items: Interest[] };

const i = (key: string, he: string, en: string, emoji: string): Interest => ({ key, he, en, emoji });

export const INTEREST_CATEGORIES: Category[] = [
  { key: "tech", he: "טכנולוגיה ו-AI", en: "Tech & AI", items: [
    i("ai", "בינה מלאכותית", "AI", "🤖"), i("coding", "תכנות", "Coding", "💻"),
    i("startups", "סטארטאפים ויזמות", "Startups", "🚀"), i("data-science", "מדע נתונים", "Data science", "📊"),
    i("cyber", "סייבר", "Cybersecurity", "🔐"), i("robotics", "רובוטיקה", "Robotics", "🦾"),
    i("ux-ui", "עיצוב UX/UI", "UX/UI design", "📱"), i("crypto", "בלוקצ'יין וקריפטו", "Blockchain & crypto", "🪙"),
    i("gadgets", "גאדג'טים", "Gadgets", "🔌"), i("product", "ניהול מוצר", "Product", "📦"),
  ] },
  { key: "sport", he: "ספורט", en: "Sport", items: [
    i("football", "כדורגל", "Football", "⚽"), i("basketball", "כדורסל", "Basketball", "🏀"),
    i("running", "ריצה", "Running", "🏃"), i("gym", "חדר כושר", "Gym", "🏋️"),
    i("yoga", "יוגה", "Yoga", "🧘"), i("swimming", "שחייה", "Swimming", "🏊"),
    i("cycling", "אופניים", "Cycling", "🚴"), i("tennis", "טניס ופאדל", "Tennis & padel", "🎾"),
    i("surfing", "גלישה", "Surfing", "🏄"), i("martial-arts", "אומנויות לחימה", "Martial arts", "🥋"),
  ] },
  { key: "music", he: "מוזיקה", en: "Music", items: [
    i("instrument", "נגינה", "Playing music", "🎸"), i("singing", "שירה", "Singing", "🎤"),
    i("concerts", "הופעות ופסטיבלים", "Concerts & festivals", "🎪"), i("electronic", "DJ ומוזיקה אלקטרונית", "DJ & electronic", "🎛️"),
    i("rock", "רוק", "Rock", "🤘"), i("hip-hop", "היפ הופ", "Hip hop", "🎙️"),
    i("jazz", "ג'אז", "Jazz", "🎷"), i("israeli-music", "מוזיקה ישראלית", "Israeli music", "🇮🇱"),
    i("classical", "מוזיקה קלאסית", "Classical music", "🎻"), i("music-production", "הפקה מוזיקלית", "Music production", "🎚️"),
  ] },
  { key: "art", he: "אמנות ויצירה", en: "Art & making", items: [
    i("photography", "צילום", "Photography", "📷"), i("drawing", "ציור ורישום", "Drawing & painting", "🎨"),
    i("writing", "כתיבה", "Writing", "✍️"), i("graphic-design", "עיצוב גרפי", "Graphic design", "🖌️"),
    i("film", "קולנוע", "Film", "🎬"), i("theater", "תיאטרון", "Theater", "🎭"),
    i("dance", "ריקוד", "Dance", "💃"), i("fashion", "אופנה", "Fashion", "👗"),
    i("diy", "עבודות יד ו-DIY", "Crafts & DIY", "🧶"), i("content", "יצירת תוכן ווידאו", "Video & content", "📹"),
  ] },
  { key: "food", he: "יציאות ואוכל", en: "Going out & food", items: [
    i("cooking", "בישול", "Cooking", "🍳"), i("baking", "אפייה", "Baking", "🥐"),
    i("coffee", "קפה", "Coffee", "☕"), i("wine", "יין", "Wine", "🍷"),
    i("beer", "בירה", "Beer", "🍺"), i("restaurants", "מסעדות", "Restaurants", "🍽️"),
    i("parties", "מסיבות", "Parties", "🎉"), i("vegan", "טבעונות וצמחונות", "Vegan & vegetarian", "🥗"),
    i("standup", "סטנדאפ", "Stand-up", "😂"), i("street-food", "אוכל רחוב", "Street food", "🌮"),
  ] },
  { key: "outdoors", he: "טבע וטיולים", en: "Outdoors & travel", items: [
    i("hiking", "טיולים", "Hiking", "🏔️"), i("camping", "קמפינג", "Camping", "⛺"),
    i("travel", "טיולים בחו\"ל", "Travel abroad", "✈️"), i("beach", "ים וחופים", "Sea & beaches", "🏖️"),
    i("diving", "צלילה", "Diving", "🤿"), i("climbing", "טיפוס", "Climbing", "🧗"),
    i("skiing", "סקי ושלג", "Skiing & snow", "⛷️"), i("gardening", "גינון", "Gardening", "🌱"),
    i("animals", "בעלי חיים", "Animals", "🐶"), i("sustainability", "קיימות וסביבה", "Sustainability", "♻️"),
  ] },
  { key: "games", he: "משחקים", en: "Games", items: [
    i("video-games", "משחקי מחשב", "Video games", "🎮"), i("board-games", "משחקי קופסה", "Board games", "🎲"),
    i("chess", "שחמט", "Chess", "♟️"), i("cards", "קלפים ופוקר", "Cards & poker", "🃏"),
    i("escape-rooms", "חדרי בריחה", "Escape rooms", "🔑"), i("mobile-games", "משחקי מובייל", "Mobile games", "📲"),
    i("rpg", "משחקי תפקידים", "Role-playing games", "🐉"), i("puzzles", "חידות וחשיבה", "Puzzles", "🧩"),
    i("esports", "אי-ספורט", "Esports", "🏆"), i("trivia", "טריוויה", "Trivia", "❓"),
  ] },
  { key: "mind", he: "ידע ותחביבים", en: "Ideas & hobbies", items: [
    i("books", "ספרים", "Books", "📚"), i("podcasts", "פודקאסטים", "Podcasts", "🎧"),
    i("history", "היסטוריה", "History", "🏛️"), i("philosophy", "פילוסופיה", "Philosophy", "🤔"),
    i("psychology", "פסיכולוגיה", "Psychology", "🧠"), i("space", "חלל ואסטרונומיה", "Space & astronomy", "🔭"),
    i("investing", "השקעות ושוק ההון", "Investing", "📈"), i("languages", "שפות", "Languages", "🗣️"),
    i("volunteering", "התנדבות", "Volunteering", "💛"), i("tv-series", "סדרות", "TV series", "📺"),
  ] },
];

const BY_KEY = new Map(INTEREST_CATEGORIES.flatMap((c) => c.items.map((it) => [it.key, it] as const)));

/** One interest for display, or null for a key no longer on the list. */
export function interestLabel(key: string, locale: string) {
  const it = BY_KEY.get(key);
  return it ? { key, label: locale === "en" ? it.en : it.he, emoji: it.emoji } : null;
}

/** Form values → keys to save: known keys only, no repeats, at most 5, in the order given. */
export function cleanInterests(values: unknown[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    if (typeof v === "string" && BY_KEY.has(v) && !out.includes(v)) out.push(v);
    if (out.length === MAX_INTERESTS) break;
  }
  return out;
}

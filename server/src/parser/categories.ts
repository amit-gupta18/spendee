import { CATEGORY_TYPE, type Category, type SpendType } from "../../../shared/index";

// Keyword → category, using the Need / Want / Future Me framework.
// Order matters: the first matching rule wins.
const RULES: [Category, RegExp][] = [
  ["Future Me", /\b(sip|mutual fund|mf|fd|rd|savings?|invest(ment)?|stocks?|shares?|gold|ppf|nps|emergency fund|piggy|gullak|bachat)\b/],
  [
    "Relationships & Generosity",
    /\b(gift|gifts|tohfa|birthday|bday|donation|daan|charity|mandir|temple|gurudwara|church|mosque|shagun|wedding|shaadi|anniversary|treat|mummy|papa|mom|dad|maa|bhai|behen|didi|family|ghar bheje|parents)\b/,
  ],
  [
    "Performance & Growth",
    /\b(book|books|kitab|kitaab|course|udemy|coursera|class|classes|tuition|coaching|college|semester|exam|admission|form|notes|xerox|photocopy|printout|print|stationery|pen|pencil|copy|notebook|gym|protein|workshop|certification|laptop|software|subscription course|library)\b/,
  ],
  [
    "Life Infrastructure",
    /\b(rent|kiraya|pg|hostel|mess|tiffin|grocery|groceries|ration|sabzi|sabji|vegetables?|fruits?|doodh|milk|bread|eggs?|atta|chawal|rice|dal|blinkit|zepto|instamart|bigbasket|dmart|auto|rickshaw|cab|uber|ola|rapido|metro|bus|train|ticket|petrol|diesel|fuel|recharge|mobile|wifi|internet|broadband|electricity|bijli|bill|water|pani|gas|cylinder|medicine|dawai|dawa|doctor|hospital|pharmacy|chemist|laundry|dhobi|soap|shampoo|toothpaste|haircut|salon|repair|emi|insurance)\b/,
  ],
  [
    "Lifestyle Enjoyment",
    /\b(momos?|pizza|burger|swiggy|zomato|chai|tea|coffee|samosa|maggi|chips|cold drink|coke|pepsi|juice|lassi|ice ?cream|kulfi|chocolate|snacks?|dinner|lunch|breakfast|nashta|khana|biryani|rolls?|dosa|chaat|pani puri|golgappe|pav bhaji|vada pav|shawarma|kfc|mcdonalds?|dominos?|starbucks|cafe|restaurant|dhaba|party|movie|movies|film|pvr|inox|netflix|prime|hotstar|spotify|youtube premium|game|games|gaming|shopping|clothes|kapde|shoes|tshirt|t shirt|jeans|myntra|amazon|flipkart|meesho|ajio|trip|travel|outing|beer|drinks|bar|club|concert|perfume|watch|headphones|earphones)\b/,
  ],
];

const FOOD = /\b(momos?|pizza|burger|swiggy|zomato|chai|tea|coffee|samosa|maggi|chips|cold drink|juice|lassi|ice ?cream|snacks?|dinner|lunch|breakfast|nashta|khana|biryani|rolls?|dosa|chaat|pani puri|vada pav|shawarma|kfc|mcdonalds?|dominos?|cafe|restaurant|dhaba|mess|tiffin|grocery|groceries|sabzi|fruits?|milk|doodh|bread|eggs?|food)\b/i;

export const isFood = (description: string) => FOOD.test(description);

export interface CategoryGuess {
  category: Category;
  type: SpendType;
  matched: boolean;
}

export function categorize(description: string): CategoryGuess {
  const d = description.toLowerCase();
  for (const [category, re] of RULES) {
    if (re.test(d)) return { category, type: CATEGORY_TYPE[category], matched: true };
  }
  return { category: "Lifestyle Enjoyment", type: "Want", matched: false };
}

export const typeOf = (c: Category): SpendType => CATEGORY_TYPE[c];

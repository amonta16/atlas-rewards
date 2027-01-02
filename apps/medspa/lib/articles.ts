/**
 * CP-350 · "Educate yourself": short, plain articles on Home. They teach; they never sell a treatment.
 * Our own words, one library for every clinic. An article about a treatment shows only where the clinic offers it.
 * House rules: no brand names, no promised results, risks said plainly, and a source for every medical fact
 * (the app stores ask for sources too).
 */
import type { MedspaTreatment } from "./medspa";

export type Article = {
  id: string; title: string; excerpt: string; image: string;
  sections: { title: string; text?: string; points?: string[] }[];
  sources: { label: string; url: string }[];
  /** Treatments it is about, by name. None = it fits every clinic. */
  about?: RegExp;
};
const IMG = "/medspa-example";
const AAD = "https://www.aad.org/public", FDA = "https://www.fda.gov/medical-devices/aesthetic-cosmetic-devices";

export const ARTICLES: Article[] = [
  {
    id: "wrinkle-relaxers", title: "Wrinkle Relaxers, Explained Simply", image: `${IMG}/lib-eyes.jpg`,
    about: /botox|dysport|xeomin|daxxify|jeuveau|letybo|neurotoxin|\btox\b|wrinkle relax/i,
    excerpt: "What they do, when you start to see a change, and how long it usually lasts before the lines come back.",
    sections: [
      { title: "What they do", text: "Some lines show up because a muscle folds the skin over and over, like when you frown or squint. A wrinkle relaxer is a small injection that quiets that muscle for a while, so the skin over it folds less. It's used most for frown lines and crow's feet." },
      { title: "When you'll notice it", text: "It isn't instant. Most people see a change within 3 to 7 days. If you have an event coming up, leave yourself more time than that." },
      { title: "How long it lasts", text: "Usually about 3 to 4 months, sometimes longer. Then the muscle starts moving again and the lines return. Nothing is permanent, and you can stop whenever you like." },
      { title: "Good questions to ask", points: ["Who does the injection, and how were they trained?", "Which product do you use?", "What side effects should I watch for?", "What should I avoid before and after?", "What happens if I don't like how it looks?"] },
    ],
    sources: [{ label: "American Academy of Dermatology: Botulinum toxin overview", url: `${AAD}/cosmetic/wrinkles/botulinum-toxin-overview` }, { label: "American Academy of Dermatology: Botulinum toxin FAQs", url: `${AAD}/cosmetic/wrinkles/botulinum-toxin-faqs` }],
  },
  {
    id: "before-filler", title: "Thinking About Filler? Start With These Questions", image: `${IMG}/t-restylane-lyft.jpg`,
    about: /juv[eé]derm|restylane|belotero|\brha\b|voluma|vollure|revanesse|filler/i,
    excerpt: "Filler adds volume where a face has lost it. Here's what's normal afterward, what's serious, and what to ask first.",
    sections: [
      { title: "What filler is", text: "A gel that's injected under the skin to add fullness, often in the cheeks, the lips or the folds around the mouth. It's different from a wrinkle relaxer, which works on the muscle instead." },
      { title: "What's common afterward", text: "Redness, swelling, bruising, soreness and itching are the usual ones. Some side effects can also show up weeks, months or even years later, so keep a record of what you had and when." },
      { title: "The rare but serious risk", text: "Filler can accidentally go into a blood vessel. It's uncommon, but it can cause lasting harm, including skin damage, vision loss or a stroke. Unusual pain, pale skin or any change in your vision during or after treatment needs medical help right away." },
      { title: "What to ask before you book", points: ["Are you licensed, and how often do you do this?", "Which filler is it, and is it approved for this area?", "Can it be dissolved if something goes wrong?", "What's your plan if there's an emergency?", "Does anything in my health history make this a bad idea?"] },
      { title: "Never do it yourself", text: "Skip fillers sold online and needle-free injector pens. The FDA has not approved any filler for home use." },
    ],
    sources: [{ label: "FDA: Dermal fillers (soft tissue fillers)", url: `${FDA}/dermal-fillers-soft-tissue-fillers` }],
  },
  {
    id: "microneedling", title: "What Microneedling Is Really Like", image: `${IMG}/t-morpheus8.jpg`,
    about: /micro-?needl|skinpen|rf needl|vampire|morpheus/i,
    excerpt: "Tiny needles on your face sounds like a lot. Here's what happens, how your skin may look after, and who should ask more questions.",
    sections: [
      { title: "The idea behind it", text: "A handheld device makes many tiny punctures in the top layers of skin, and your skin then goes through its own repair process. People usually look into it for acne scars or uneven texture." },
      { title: "How your skin may look after", text: "Redness, dryness, rough or peeling skin, itching, bruising and light crusting are all common. Plan it for a week when you don't mind looking a little pink." },
      { title: "When to speak up first", points: ["You get cold sores. Microneedling can bring them back.", "You have a darker skin tone. Ask how they lower the chance of light or dark patches.", "You have a skin infection, take blood thinners, or have diabetes that isn't under control."] },
      { title: "If it also uses heat", text: "Some devices add radiofrequency, which heats the skin under the surface. That's a medical procedure with its own risks, including burns, scarring and nerve damage. Ask who does it and how they were trained on that exact device." },
      { title: "One thing to insist on", text: "A new, sterile needle tip, just for you. Used tips aren't safe, even after cleaning." },
    ],
    sources: [{ label: "FDA: Microneedling devices", url: `${FDA}/microneedling-devices` }, { label: "FDA: Risks with radiofrequency microneedling", url: "https://www.fda.gov/medical-devices/safety-communications/potential-risks-certain-uses-radiofrequency-rf-microneedling-fda-safety-communication" }],
  },
  {
    id: "laser-hair-removal", title: "Laser Hair Removal: How to Get Ready", image: `${IMG}/t-alma-harmony.jpg`,
    about: /hair removal/i,
    excerpt: "Why it takes more than one visit, why a tan means waiting, and how to plan your sessions around the season.",
    sections: [
      { title: "Plan on a series", text: "One visit won't do it. Many people need six or more, and they're often about six weeks apart. Count backward from the day you want to be finished." },
      { title: "Lose the tan first", text: "A tan has to fade completely before treatment is safe. That includes tanning beds. It's why a lot of people start in fall or winter." },
      { title: "Between visits", points: ["Keep treated skin out of direct sun.", "Use a broad-spectrum sunscreen, SPF 30 or higher, on skin that isn't covered.", "Follow your clinic's own instructions on shaving and skincare."] },
      { title: "The day after", text: "Most people go straight back to their normal day. Ask your provider what's normal for your skin and what should make you call." },
    ],
    sources: [{ label: "American Academy of Dermatology: Laser hair removal FAQs", url: `${AAD}/cosmetic/hair-removal/laser-hair-removal-faqs` }, { label: "American Academy of Dermatology: How to prepare", url: `${AAD}/cosmetic/hair-removal/laser-hair-removal-preparation` }],
  },
  {
    id: "chemical-peels", title: "Light, Medium or Deep: How Peels Differ", image: `${IMG}/lib-tightening.jpg`,
    about: /\bpeel/i,
    excerpt: "The word “peel” covers everything from a lunch-break refresh to weeks of healing. Here's how to tell them apart.",
    sections: [
      { title: "Why depth matters", text: "A peel uses a solution to lift away outer layers of skin. The deeper it goes, the longer your skin needs to heal. So before anything else, ask which depth is being suggested for you." },
      { title: "How long healing takes", points: ["Light peel: about 1 to 7 days.", "Medium peel: about 7 to 14 days.", "Deep peel: about 14 to 21 days."] },
      { title: "Looking after your skin", text: "Don't scratch, rub or pick, even when it flakes. That can cause an infection. Wait on makeup until the skin has healed, and use only the products your provider says are fine." },
      { title: "Sun is the big one", text: "After a medium peel, stay out of the sun until you've healed. After a deep peel, that can mean 3 to 6 months. If you have a beach trip coming, say so before you book." },
    ],
    sources: [{ label: "American Academy of Dermatology: Chemical peel FAQs", url: `${AAD}/cosmetic/younger-looking/chemical-peels-faqs` }],
  },
  {
    id: "first-facial", title: "Your First Facial, Start to Finish", image: `${IMG}/t-hydrafacial.jpg`,
    about: /facial|hydra|diamond ?glow|dermaplan/i,
    excerpt: "What happens once you lie down, what to tell the person doing it, and how to treat your skin that evening.",
    sections: [
      { title: "What usually happens", text: "Most facials follow the same path: your skin is cleansed, looked at, exfoliated, then finished with a mask or serum and moisturizer. Some add clearing out pores. Every clinic does it a little differently, so ask what yours includes." },
      { title: "What to tell them first", points: ["Allergies, and any product that has bothered your skin.", "Everything you use now, especially retinol or acne treatments.", "Recent sunburn, waxing, or other treatments.", "If you're pregnant or might be."] },
      { title: "That evening", text: "Keep it simple: a gentle cleanser, moisturizer, and nothing new. If your skin feels tender, leave strong products for another night." },
      { title: "Say something if it stings", text: "You can ask to stop or go lighter at any point. Nobody will mind, and it helps them do a better job." },
    ],
    sources: [],
  },
  {
    id: "sunscreen", title: "The Morning Habit That Matters Most: Sunscreen", image: `${IMG}/lib-mood.jpg`,
    excerpt: "How much to use, which kind to buy, and the part almost everyone skips. Two minutes, every morning.",
    sections: [
      { title: "What to look for", text: "Three things on the label: broad-spectrum, SPF 30 or higher, and water-resistant. SPF 30 blocks about 97 percent of the sun's UVB rays." },
      { title: "Use more than you think", text: "Most adults need about an ounce to cover the skin their clothes don't. That's a full shot glass. Put it on around 15 minutes before you go outside so it has time to work." },
      { title: "The part people skip", text: "Put it on again about every two hours outdoors, and after you swim or sweat. Cloudy days count." },
      { title: "If you get dark spots", text: "Ordinary visible light can darken skin too, especially deeper skin tones. A tinted sunscreen with iron oxide helps protect against that." },
    ],
    sources: [{ label: "American Academy of Dermatology: Sunscreen FAQs", url: `${AAD}/everyday-care/sun-protection/shade-clothing-sunscreen/sunscreen-faqs` }, { label: "American Academy of Dermatology: How to apply sunscreen", url: `${AAD}/everyday-care/sun-protection/shade-clothing-sunscreen/how-to-apply-sunscreen` }],
  },
  {
    id: "start-retinol", title: "How to Start Retinol Without the Irritation", image: `${IMG}/t-botox.jpg`,
    excerpt: "Most people quit because they start too fast. A slower way to begin, and who should skip it completely.",
    sections: [
      { title: "Go slowly", text: "Start with two or three nights a week for a couple of weeks. If your skin stays calm, add another night. There's no prize for using it daily on day one." },
      { title: "Moisturizer first is fine", text: "If your skin is sensitive, put moisturizer on first and retinol on top. It softens the effect while your skin gets used to it." },
      { title: "When to slow down", text: "Ongoing redness, burning or peeling means it's too much. Take a few nights off. On darker skin, irritation can leave dark marks, so don't push through it." },
      { title: "Who should skip it", text: "Don't use retinoids, including store-bought retinol, while you're pregnant or trying to be. Ask your doctor first. If your skin is very dry or reacts easily, ask a professional before you start." },
      { title: "Before a treatment", text: "Tell your provider you use it. They may ask you to stop for a few days first." },
    ],
    sources: [{ label: "American Academy of Dermatology: Retinoid or retinol?", url: `${AAD}/everyday-care/skin-care-secrets/anti-aging/retinoid-retinol` }, { label: "American Academy of Dermatology: Pregnancy skin care", url: `${AAD}/everyday-care/skin-care-secrets/routine/pregnancy-skin-care` }],
  },
  {
    id: "first-visit", title: "Your First Med Spa Visit: What to Bring and Ask", image: `${IMG}/t-sofwave.jpg`,
    excerpt: "Nervous is normal. A short list to bring with you, and the questions that tell you you're in good hands.",
    sections: [
      { title: "Bring this with you", points: ["A list of your medicines, vitamins and supplements.", "Allergies and health conditions, even ones that seem unrelated.", "Any past treatments, and how your skin reacted.", "Dates you need to look your best, like a wedding or photos."] },
      { title: "Say what bothers you, not what you want done", text: "“I look tired” is more useful than naming a treatment. There's often more than one way to get there, and sometimes the right answer is to wait." },
      { title: "Questions worth asking", points: ["Who will treat me, and what are they licensed to do?", "What are the risks for someone like me?", "How many visits, and what will it cost in total?", "How long until my skin looks normal again?", "Who do I call if something feels wrong?"] },
      { title: "You can say “let me think about it”", text: "You never have to decide the same day. A good clinic will be happy for you to go home and sleep on it." },
    ],
    sources: [],
  },
];

type Named = Pick<MedspaTreatment, "name">;
export const fits = (a: Article, menu: Named[]) => !a.about || menu.some((t) => a.about!.test(t.name));
export const articleById = (id: string) => ARTICLES.find((a) => a.id === id) ?? null;

/** The clinic's articles, taking turns between its own treatments and everyday skin care so Home never shows three of a kind. */
export function articlesFor(menu: Named[]): Article[] {
  const own = ARTICLES.filter((a) => a.about && fits(a, menu)), all = ARTICLES.filter((a) => !a.about), out: Article[] = [];
  while (own.length || all.length) out.push(...own.splice(0, 1), ...all.splice(0, 1));
  return out;
}

/** About how long it takes to read, at 200 words a minute. */
export function minutes(a: Article): number {
  const words = a.sections.flatMap((s) => [s.title, s.text ?? "", ...(s.points ?? [])]).join(" ").split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}

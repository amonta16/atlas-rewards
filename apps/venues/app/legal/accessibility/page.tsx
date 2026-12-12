export const metadata = {
  title: "Accessibility — Atlas Engine",
  description: "Atlas Engine's commitment to accessible websites and apps, and how to get help.",
};

/**
 * Accessibility statement. Linked from every site footer and the patient /
 * customer apps. Update "Last reviewed" after each audit (run axe + a
 * keyboard pass on the public pages; see docs/ACCESSIBILITY.md).
 */
export default function AccessibilityPage() {
  return (
    <article className="prose prose-zinc max-w-none">
      <h1 className="text-3xl font-extrabold tracking-tight">Accessibility</h1>
      <p className="text-sm text-zinc-600">Last reviewed: December 11, 2026</p>

      <p className="mt-4 leading-relaxed">
        Atlas Engine wants everyone to be able to use our websites and the apps we build for local businesses,
        including people who use screen readers, keyboards, switch controls, captions, magnification or other
        assistive technology.
      </p>

      <h2 className="text-xl font-bold mt-10 mb-2">Our standard</h2>
      <p>
        We aim to meet the{" "}
        <a href="https://www.w3.org/TR/WCAG22/" className="underline">Web Content Accessibility Guidelines (WCAG) 2.2</a>{" "}
        at level AA. This covers atlas-engine.app, med.atlas-engine.app, and the customer and patient apps we run for
        businesses.
      </p>

      <h2 className="text-xl font-bold mt-10 mb-2">What we do</h2>
      <ul>
        <li>Pages can be zoomed and read at larger text sizes on phones and computers.</li>
        <li>Everything can be used with a keyboard, with a visible focus outline and a &quot;Skip to content&quot; link.</li>
        <li>Text meets WCAG contrast ratios, and images have text descriptions.</li>
        <li>Animations are reduced or turned off when your device asks for reduced motion.</li>
        <li>
          Interactive features have a non-drag option: before/after photo sliders work with arrow keys or a tap,
          scratch-off gifts have a &quot;Reveal without scratching&quot; button, and waivers can be signed by typing
          your name.
        </li>
        <li>We test with automated tools (axe) and by hand with a keyboard and screen readers, and we fix problems we find.</li>
      </ul>

      <h2 className="text-xl font-bold mt-10 mb-2">Known limits</h2>
      <ul>
        <li>
          Some videos don&apos;t have captions yet. We&apos;re adding them; if you need a transcript now, email us and
          we&apos;ll send one.
        </li>
        <li>
          Photos, videos, colors and text that a business adds to its own app are chosen by that business. If something a
          business added is hard to use, tell us and we&apos;ll work with them to fix it.
        </li>
        <li>
          Some third-party services (for example payment or map pages) are run by other companies, and we can&apos;t
          fully control their accessibility.
        </li>
      </ul>

      <h2 className="text-xl font-bold mt-10 mb-2">Need help or found a problem?</h2>
      <p>
        If anything on our sites or apps is hard to use, please tell us. We&apos;ll help you get what you need another
        way (for example by email, phone or in person through the business) and fix the problem.
      </p>
      <ul>
        <li>
          Email: <a href="mailto:hello@atlas-engine.app?subject=Accessibility" className="underline">hello@atlas-engine.app</a>{" "}
          (subject &quot;Accessibility&quot;)
        </li>
        <li>
          Or use our <a href="/support" className="underline">support page</a>.
        </li>
      </ul>
      <p>
        Please include the page or app screen and what happened. We aim to reply within 2 business days.
      </p>
    </article>
  );
}

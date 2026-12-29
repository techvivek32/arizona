import type { Metadata } from "next";
import Link from "next/link";
import { loadSiteContent } from "@/lib/repo";
import { site } from "@/lib/site";
import { DEFAULT_SITE_CONTENT } from "@/lib/site-content";
import { Container, Eyebrow } from "@/components/site/ui";

export const metadata: Metadata = {
  title: `Privacy Policy — ${site.name}`,
  description:
    "How Arizona Women Specialists collects, uses and protects your information, including the cookies and advertising tools used on this website.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/privacy" },
};

/**
 * Plain-language privacy notice. Two things make this page load-bearing rather
 * than boilerplate: it is the notice we owe visitors for the Meta pixel and the
 * Google tag, and
 * it is the page the footer link points at. Keep both true if either changes.
 */

const UPDATED = "November 16, 2026";

/** Section titles, in order — they drive both the headings and the contents list. */
const SECTIONS = [
  "The short version",
  "Who we are",
  "What we collect",
  "How we use it",
  "Cookies and similar technologies",
  "What we send to Meta and Google — and what we never send",
  "Your choices",
  "Your medical records",
  "How long we keep things",
  "Children",
  "Changes to this policy",
  "Contact us",
] as const;

function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function H({ children }: { children: string }) {
  return (
    <h2
      id={slug(children)}
      className="mt-14 border-t border-mist pt-10 font-display text-[clamp(1.6rem,2.6vw,2rem)] font-normal leading-tight text-plum first:mt-0 first:border-0 first:pt-0"
    >
      {children}
    </h2>
  );
}

function P({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`mt-4 text-[1.05rem] leading-[1.75] text-plum-soft ${className}`}>{children}</p>
  );
}

function List({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {items.map((item, index) => (
        <li key={index} className="flex gap-3 text-[1.05rem] leading-[1.7] text-plum-soft">
          <span aria-hidden className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-wine" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function PrivacyPage() {
  const { offices } = await loadSiteContent().catch(() => DEFAULT_SITE_CONTENT);
  return (
    <>
      <header className="border-b border-mist bg-ivory">
        <Container className="pb-14 pt-[clamp(3rem,7vw,5rem)]">
          <Eyebrow>Legal</Eyebrow>
          <h1 className="mt-5 font-display text-[clamp(2.6rem,6vw,4.4rem)] font-normal leading-[1.02] tracking-[-0.02em] text-plum">
            Privacy Policy
          </h1>
          <p className="mt-5 max-w-[52ch] text-[1.12rem] leading-relaxed text-plum-soft">
            How we handle your information at {site.name}.
          </p>
          <p className="mt-3 text-[0.92rem] text-stone">Last updated: {UPDATED}</p>
        </Container>
      </header>

      <Container className="grid gap-12 py-[clamp(3rem,7vw,5.5rem)] min-[1000px]:grid-cols-[260px_minmax(0,68ch)] min-[1000px]:gap-20">
        <nav
          aria-label="On this page"
          className="min-[1000px]:sticky min-[1000px]:top-28 min-[1000px]:self-start"
        >
          <p className="text-[0.75rem] font-semibold uppercase tracking-[0.2em] text-wine">
            On this page
          </p>
          <ol className="mt-4 border-l border-mist">
            {SECTIONS.map((title) => (
              <li key={title}>
                <a
                  href={`#${slug(title)}`}
                  className="focus-ring -ml-px block border-l border-transparent py-1.5 pl-4 text-[0.92rem] leading-snug text-plum-soft transition hover:border-wine hover:text-wine"
                >
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article>
          <H>The short version</H>
          <P>
            We collect what we need to book your appointment and care for you, and nothing more. We
            do not sell your information.{" "}
            <strong className="text-plum">
              We never send your health information — including your reason for visit, date of
              birth, sex, or insurance — to Facebook, Instagram, Google, or any other advertising
              company.
            </strong>{" "}
            Advertising cookies are off until you allow them; if you say no — or simply ignore the
            question — nothing is loaded and the site works exactly the same.
          </P>

          <H>Who we are</H>
          <P>
            {site.name} operates this website and the clinics at{" "}
            {offices.map((office) => office.address.join(", ")).join(" and ")}. You can reach us on{" "}
            <a href={site.phoneHref} className="font-semibold text-wine link-underline">
              {site.phone}
            </a>
            , by fax on {site.fax}, by email at{" "}
            <a href={site.emailHref} className="font-semibold text-wine link-underline">
              {site.email}
            </a>{" "}
            or through our{" "}
            <Link href="/contact" className="font-semibold text-wine link-underline">
              contact page
            </Link>
            .
          </P>

          <H>What we collect</H>
          <P>When you create an account or book an appointment, we ask for:</P>
          <List
            items={[
              "Your name and email address, so we can create your account and confirm your booking.",
              "A one-time code sent to your email, to verify the address belongs to you.",
              "Your date of birth and sex, which the office needs to identify you correctly in your medical record.",
              "Your reason for visit and insurance details, so the right amount of time and the right coverage are ready when you arrive.",
              "Your mobile phone number, home address and a photo of your ID, so the office can reach you and confirm who you are at your visit. Only office staff can see your ID photo.",
            ]}
          />
          <P>
            We also record basic technical information every website records — your IP address,
            browser type, and which pages you opened. This is used to keep the site running and
            secure.
          </P>

          <H>How we use it</H>
          <List
            items={[
              "To schedule, confirm, change and cancel your appointments.",
              "To verify your email address and keep your account secure.",
              "To provide medical care and maintain your records, as any clinic does.",
              "To understand, in aggregate, how many people find and use the website.",
            ]}
          />
          <P>We do not sell your personal information, and we do not rent or trade it.</P>

          <H>Cookies and similar technologies</H>
          <P>This website uses a small number of cookies. They fall into two groups.</P>

          <h3 className="mt-8 font-display text-[1.3rem] text-plum">
            Necessary cookies — always on
          </h3>
          <P>
            These keep you signed in and keep the site secure. The site cannot work without them, so
            they are not optional. They are set by us, not by anyone else.
          </P>

          <h3 className="mt-8 font-display text-[1.3rem] text-plum">
            Advertising cookies — only if you allow them
          </h3>
          <P>
            We advertise our services on Facebook, Instagram and Google. To understand whether those
            ads actually help people find care, we use the{" "}
            <strong className="text-plum">Meta Pixel and Meta Conversions API</strong>, provided by
            Meta Platforms, Inc., and the{" "}
            <strong className="text-plum">Google tag (Google Analytics and Google Ads conversion tracking)</strong>,
            provided by Google LLC.
          </P>
          <P>These place or read the following cookies:</P>
          <List
            items={[
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">_fbp</code> — set by
                Meta to recognise the same browser across visits.
              </>,
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">_fbc</code> — records
                that you arrived from a Facebook or Instagram ad.
              </>,
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">awsp_fbclid</code> —
                our own cookie, holding the click identifier from an ad link so it is not lost while
                you browse. It is never shared with Meta if you have opted out.
              </>,
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">awsp_src</code> —
                our own cookie, noting which ad campaign link you arrived from (for 30 days). If you
                book, our office sees that the booking came from that campaign, so we can tell which
                ads help people find care. We also count, as daily totals only, how many visitors from each
                ad open our booking page, stay on it, tap our phone number and how far they get in the form, with nothing that says who
                they are. It is kept in our own records and never shared.
              </>,
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">awsp_booking_draft</code> —
                not a cookie but your browser&rsquo;s own storage: while you fill in the booking form,
                what you type (and your ID photo) is kept on your device only, so a page reload
                doesn&rsquo;t empty the form. It is never sent anywhere until you book, and it is
                deleted when the booking goes through, when you tap &ldquo;Start over&rdquo;, or
                after two hours.
              </>,
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">_ga</code> and <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">_ga_*</code> — set by Google Analytics to count visits
                to our public pages.
              </>,
              <>
                <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">_gcl_au</code> and <code className="rounded bg-shell px-1.5 py-0.5 text-[0.9em]">_gcl_aw</code> — set by Google Ads to record that
                you arrived from a Google ad, so a booking can be credited to it.
              </>,
            ]}
          />
          <P>
            <strong className="text-plum">These are off until you allow them.</strong> A notice at
            the bottom of the page asks on your first visit. Until you choose &ldquo;Allow&rdquo;,
            neither the Meta nor the Google script is loaded, no advertising cookie is set, and
            nothing is sent. Your choice is remembered for six months.
          </P>
          <P>
            If your browser sends a Global Privacy Control or Do Not Track signal, we treat that as
            opting out automatically. You will not even see the notice, and nothing is loaded or
            sent.
          </P>

          <h3 className="mt-8 font-display text-[1.3rem] text-plum">
            Booking happens on this website
          </h3>
          <P>
            When you choose &ldquo;Book Now&rdquo;, you book with us directly, on this website. The
            details you enter are the ones listed under &ldquo;What we collect&rdquo; above; they
            are stored by us and used by our office for your appointment.
          </P>

          <H>What we send to Meta and Google — and what we never send</H>
          <P>
            Only if you have allowed it, we tell Meta that an anonymous visitor viewed a page, tapped
            our phone number, chose to book, created an account, or completed a booking. Google
            Analytics counts visits to our public pages, and Google Ads is told when a booking is
            completed. That is the whole picture. They are told that a booking happened — never
            what it is for, with whom, or when.
          </P>
          <P>
            Neither is used on pages about you: your appointment links, My bookings, check-in, the
            staff area or our health articles never load these tools. We have switched off Google
            signals and ad personalisation, so your visit is not used to build advertising
            audiences.
          </P>
          <P className="font-semibold">We never send Meta or Google:</P>
          <List
            items={[
              "Your name, email address or phone number.",
              "Your date of birth or sex.",
              "Your reason for visit, or any medical condition, symptom, test or service.",
              "Your insurance carrier or plan.",
              "Any account identifier that could be traced back to you.",
            ]}
          />
          <P>
            We have also configured our advertising account so that Meta&apos;s automatic collection
            of form fields is switched off, and we apply Meta&apos;s Limited Data Use flag to every
            event we send.
          </P>
          <P>
            Neither Meta nor Google is a business associate of this practice, and neither has signed
            a business associate agreement. That is precisely why no protected health information is
            ever shared with them. You can read{" "}
            <a
              href="https://www.facebook.com/privacy/policy"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-wine link-underline"
            >
              Meta&apos;s own privacy policy
            </a>{" "}
            and{" "}
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-wine link-underline"
            >
              Google&apos;s privacy policy
            </a>{" "}
            for how they handle the data they do receive.
          </P>

          <H>Your choices</H>
          <List
            items={[
              "Choose \u201cNo thanks\u201d (or just ignore the notice) and nothing is loaded or sent.",
              "Change your mind at any time by clearing this site's cookies in your browser, which brings the notice back.",
              "Turn on Global Privacy Control or Do Not Track in your browser — we honour both automatically, and you will not see the notice at all.",
              "Book by phone instead. Calling us involves no website tracking of any kind.",
            ]}
          />
          <P>
            Depending on where you live, you may have additional rights to see, correct, or delete
            the information we hold about you. Contact us and we will help.
          </P>

          <H>Your medical records</H>
          <P>
            Information held in your medical record is protected separately under HIPAA and Arizona
            law, and is governed by our Notice of Privacy Practices, which you receive at your
            visit. Nothing in this website policy reduces those protections.
          </P>

          <H>How long we keep things</H>
          <P>
            Account and booking records are kept for as long as you are a patient and for the period
            required by Arizona medical record retention rules. Website cookies expire on their own
            — the advertising cookies described above last no longer than 90 days.
          </P>

          <H>Children</H>
          <P>
            This website is not directed at children under 13, and we do not knowingly collect their
            information online. Our advertising is directed only at adults aged 18 and over.
          </P>

          <H>Changes to this policy</H>
          <P>
            If we change how we use information, we will update this page and change the date at the
            top. If the change is significant, we will make it obvious rather than quiet.
          </P>

          <H>Contact us</H>
          <P>
            Questions about this policy, or about the information we hold on you? Call{" "}
            <a href={site.phoneHref} className="font-semibold text-wine link-underline">
              {site.phone}
            </a>
            , fax {site.fax}, email{" "}
            <a href={site.emailHref} className="font-semibold text-wine link-underline">
              {site.email}
            </a>{" "}
            or visit either office. We would rather answer than have you wonder.
          </P>
        </article>
      </Container>
    </>
  );
}

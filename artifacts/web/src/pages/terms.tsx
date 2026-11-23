import { Link } from "wouter";
import { LegalShell } from "@/components/site-chrome";
import { INVITE_DISCLOSURE, VAULT_SHARING_DISCLOSURE } from "@/lib/public-copy";

const SECTIONS = [
  {
    id: "acceptance",
    title: "1. Acceptance of Terms",
    body: (
      <>
        <p>
          These Terms of Service ("Terms") form a legally binding agreement between you and 333 Lives Enterprises LLC
          ("333 Lives," "we," "us," or "our"), a limited liability company organized under the laws of North Carolina,
          USA.
        </p>
        <p className="mt-3">
          By creating an account or using the 333 Lives mobile application or website (the "Service"), you agree to
          these Terms. If you do not agree, do not use the Service.
        </p>
      </>
    ),
  },
  {
    id: "description",
    title: "2. Description of the Service",
    body: (
      <p>
        333 Lives is a personal growth and life documentation platform. It lets you record daily intentions, habits,
        gratitude, journal entries, life events, goals, workouts, legacy letters, future messages, memories, and
        Secure Vault documents. The Service also includes family and circle sharing features, an AI coaching assistant,
        and a What's Good feed for your circles.
      </p>
    ),
  },
  {
    id: "eligibility",
    title: "3. Eligibility",
    body: (
      <>
        <p>
          You must be at least 13 years old (or 16 in the European Economic Area) to use the Service. By using the
          Service you represent that you meet this age requirement. If you are under 18, you represent that a parent
          or legal guardian has reviewed and agreed to these Terms on your behalf.
        </p>
        <p className="mt-3">
          The Service is intended for personal, non-commercial use. Use of the Service for commercial purposes
          requires our prior written consent.
        </p>
      </>
    ),
  },
  {
    id: "account",
    title: "4. Your Account",
    body: (
      <>
        <p>
          You are responsible for maintaining the confidentiality of your account credentials and for all activity
          that occurs under your account. Notify us immediately at{" "}
          <a href="mailto:support@333lives.app" className="text-amber-400 hover:underline">support@333lives.app</a> if
          you suspect unauthorized access.
        </p>
        <p className="mt-3">
          You may not create an account on behalf of someone else without their explicit consent, share your account
          with others, or operate multiple accounts to circumvent a restriction or suspension.
        </p>
      </>
    ),
  },
  {
    id: "user-content",
    title: "5. Your Content",
    body: (
      <>
        <p>
          You retain full ownership of all content you create or upload to the Service ("User Content"). By using
          the Service, you grant 333 Lives a limited, non-exclusive, royalty-free license to store, process, and
          display your User Content solely as necessary to provide the Service to you.
        </p>
        <p className="mt-3">
          We do not claim ownership of your content. We do not sell, license, or share your personal reflections,
          journal entries, or Vault files with third parties except as described in our{" "}
          <Link to="/privacy-policy" className="text-amber-400 hover:underline">Privacy Policy</Link>.
        </p>
        <p className="mt-3">
          You are responsible for ensuring that your User Content does not violate any law or third-party right.
          You may not upload content that is unlawful, abusive, threatening, defamatory, obscene, or that infringes
          on intellectual property rights.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "6. Sharing and Community Features",
    body: (
      <>
        <p>The Service includes optional features that allow you to share content with others:</p>
        <ul className="list-disc pl-5 mt-2 space-y-2">
          <li>
            <strong>My Circles and invitations:</strong> {INVITE_DISCLOSURE} Posts you share to What's Good are
            visible to members of the circle you post to. You can delete your own posts at any time.
          </li>
          <li>
            <strong>Vault sharing:</strong> {VAULT_SHARING_DISCLOSURE} You are responsible for managing and turning
            off access when appropriate.
          </li>
        </ul>
        <p className="mt-3">
          You may not use sharing features to harass, stalk, or harm other users. We reserve the right to remove
          content that violates these Terms or is reported as abusive.
        </p>
      </>
    ),
  },
  {
    id: "ai-features",
    title: "7. AI Features",
    body: (
      <>
        <p>
          333 Lives offers optional AI-powered features (coaching, affirmations, insights). These are provided for
          informational and personal-growth purposes only and do not constitute professional medical, psychological,
          legal, or financial advice.
        </p>
        <p className="mt-3">
          AI responses are generated automatically and may not always be accurate, complete, or appropriate for your
          situation. You should not rely on AI-generated content for important decisions. If you are experiencing a
          mental health crisis or emergency, contact a qualified professional or emergency services immediately.
        </p>
      </>
    ),
  },
  {
    id: "purchases",
    title: "8. Pricing",
    body: (
      <>
        <p>
          333 Lives does not currently offer subscriptions or in-app purchases. If we introduce paid features or
          change pricing in the future, we will give you notice before any charge applies, and any purchase will be
          governed by the terms presented at that time and by the applicable platform's terms.
        </p>
      </>
    ),
  },
  {
    id: "prohibited",
    title: "9. Prohibited Conduct",
    body: (
      <>
        <p className="mb-2">You agree not to:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Violate any applicable law or regulation</li>
          <li>Reverse engineer, decompile, or attempt to extract the source code of the Service</li>
          <li>Use automated tools to scrape, crawl, or bulk-download data from the Service</li>
          <li>Interfere with or disrupt the integrity or performance of the Service</li>
          <li>Upload malicious code, viruses, or any software intended to damage or intercept data</li>
          <li>Attempt to gain unauthorized access to any account, system, or network</li>
          <li>Use the Service to harass, threaten, or harm any person</li>
          <li>Impersonate any person or entity</li>
        </ul>
      </>
    ),
  },
  {
    id: "ip",
    title: "10. Intellectual Property",
    body: (
      <p>
        The Service and its original content (excluding User Content), features, and functionality are and will
        remain the exclusive property of 333 Lives Enterprises LLC. The 333 Lives name, logo, and related marks
        are trademarks of 333 Lives Enterprises LLC and may not be used without prior written permission.
      </p>
    ),
  },
  {
    id: "termination",
    title: "11. Termination",
    body: (
      <>
        <p>
          You may stop using the Service and delete your account at any time from Profile → Delete account in the
          iOS app or on the web, or by emailing{" "}
          <a href="mailto:support@333lives.app" className="text-amber-400 hover:underline">support@333lives.app</a>.
        </p>
        <p className="mt-3">
          We may suspend or terminate your account without notice if you violate these Terms, engage in conduct
          that we determine to be harmful to other users or the Service, or if required by law. Upon termination,
          your right to use the Service ceases immediately. We will process deletion of your data in accordance with
          our <Link to="/privacy-policy" className="text-amber-400 hover:underline">Privacy Policy</Link>.
        </p>
      </>
    ),
  },
  {
    id: "disclaimer",
    title: "12. Disclaimer of Warranties",
    body: (
      <p>
        THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED,
        INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND
        NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, ERROR-FREE, OR SECURE.
      </p>
    ),
  },
  {
    id: "liability",
    title: "13. Limitation of Liability",
    body: (
      <p>
        TO THE FULLEST EXTENT PERMITTED BY APPLICABLE LAW, 333 LIVES ENTERPRISES LLC AND ITS OFFICERS, DIRECTORS,
        EMPLOYEES, AND AGENTS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE
        DAMAGES, OR ANY LOSS OF DATA, PROFITS, OR GOODWILL, ARISING OUT OF OR IN CONNECTION WITH YOUR USE OF THE
        SERVICE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES. OUR TOTAL LIABILITY TO YOU FOR ALL CLAIMS
        ARISING OUT OF THESE TERMS SHALL NOT EXCEED THE GREATER OF (A) THE AMOUNT YOU PAID US IN THE 12 MONTHS
        PRECEDING THE CLAIM OR (B) $100 USD.
      </p>
    ),
  },
  {
    id: "governing-law",
    title: "14. Governing Law and Disputes",
    body: (
      <p>
        These Terms are governed by and construed in accordance with the laws of the State of North Carolina, USA,
        without regard to its conflict-of-law provisions. Any dispute arising out of or relating to these Terms or
        the Service shall be resolved exclusively in the state or federal courts located in North Carolina, and you
        consent to personal jurisdiction in those courts.
      </p>
    ),
  },
  {
    id: "changes",
    title: "15. Changes to These Terms",
    body: (
      <p>
        We may update these Terms from time to time. We will notify you of material changes by posting the revised
        Terms with an updated effective date and, where appropriate, by email. Continued use
        of the Service after the effective date constitutes acceptance of the revised Terms.
      </p>
    ),
  },
  {
    id: "contact",
    title: "16. Contact",
    body: (
      <>
        <p>Questions about these Terms:</p>
        <div className="mt-3 space-y-1">
          <p><strong>333 Lives Enterprises LLC</strong></p>
          <p>North Carolina, USA</p>
          <p>Email: <a href="mailto:support@333lives.app" className="text-amber-400 hover:underline">support@333lives.app</a></p>
        </div>
      </>
    ),
  },
];

export default function Terms() {
  return (
    <LegalShell title="Terms of Service" eyebrow="Legal">
      <div className="space-y-0">
        {SECTIONS.map(({ id, title, body }) => (
          <section key={id} id={id} aria-labelledby={`${id}-h`}>
            <h2 id={`${id}-h`} className="text-base md:text-lg text-[hsl(var(--gold))] mt-12 mb-3">{title}</h2>
            <div className="legal-body text-[hsl(var(--parchment)/0.78)] text-[15px] leading-relaxed">{body}</div>
          </section>
        ))}
      </div>
    </LegalShell>
  );
}

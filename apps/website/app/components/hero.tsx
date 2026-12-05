import { ProofPointList } from "~/components/proof-point-list";
import type { proofPoints } from "~/content/site";

export function Hero({
  eyebrow,
  heading,
  body,
  points,
  email,
  cvHref,
}: {
  eyebrow: string;
  heading: string;
  body: string;
  points: typeof proofPoints;
  email: string;
  cvHref: string | null;
}) {
  return (
    <div className="hero">
      <div>
        <p className="label">{eyebrow}</p>
        <h1 className="hero-heading mt-4">{heading}</h1>
        <p className="lede">{body}</p>
        <p className="hero-actions">
          <a className="button" href={`mailto:${email}`}>
            Email me
          </a>
          {cvHref ? (
            <a className="text-link cv-link" href={cvHref} download>
              Download CV
            </a>
          ) : null}
        </p>
      </div>
      <ProofPointList points={points} />
    </div>
  );
}

import { Button } from "@mtool/ui/components/button";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Container, Section } from "../components/layout";
import { useAccount } from "../lib/store";

const MANUAL = "https://drive.google.com/drive/folders/1QnV9vO4vUec1UP2Ih2nRecJV0kqJlXYe?usp=sharing";

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-2xl leading-tight font-semibold text-heading">{children}</h2>;
}

// Text and layout of the draft by the testers (#403).
export default function Home() {
  const account = useAccount();
  return (
    <Section>
      <Container className="space-y-10 text-lg">
        <div className="space-y-4">
          <h1 className="text-3xl leading-tight font-semibold text-heading">M-Tool: the Mental Model Mapping Tool</h1>
          <p>
            M-Tool helps you capture how people understand complex systems, such as the causes and consequences of climate change, decision-making
            processes or societal transitions. Participants map their mental model by placing icons and drawing arrows between them. Audio
            instructions and visual icons make the tool suitable for diverse samples, including people with limited literacy. M-Tool is free to use
            and works both online and offline.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            {account ? (
              <Button size="lg" className="text-lg" asChild>
                <Link to="/study/overview">Go to your studies</Link>
              </Button>
            ) : (
              <>
                <Button size="lg" className="text-lg" asChild>
                  <Link to="/registration">Create an account</Link>
                </Button>
                <Button variant="outline" size="lg" className="text-lg" asChild>
                  <Link to="/login">Log in</Link>
                </Button>
              </>
            )}
          </div>
        </div>

        <div>
          <Heading>Getting started</Heading>
          <ol className="list-decimal space-y-1 pl-6">
            <li>
              <strong>Create an account</strong> and confirm your email address.
            </li>
            <li>
              <strong>Upload your media</strong> under Media: the icons, audio and videos for your study.
            </li>
            <li>
              <strong>Create a study</strong> under Studies and choose your settings.
            </li>
            <li>
              <strong>Share the study link</strong> with participants, or use the offline version for fieldwork without internet.
            </li>
          </ol>
        </div>

        <div>
          <Heading>Learn more about M-Tool</Heading>
          <ul className="list-disc space-y-1 pl-6">
            <li>
              <External href="https://www.m-tool.org/">M-Tool website</External>: case studies, publications and news
            </li>
            <li>
              <External href="https://doi.org/10.1002/sdr.1698">How M-Tool works – System Dynamics Review (open access)</External>
            </li>
            <li>
              <External href="https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.761882/full">
                Validity of M-Tool – Frontiers in Psychology (open access)
              </External>
            </li>
            <li>
              Read the <External href={MANUAL}>M-Tool manual</External> for step-by-step instructions.
            </li>
          </ul>
        </div>

        <div>
          <Heading>Analyse your data</Heading>
          <ul className="list-disc space-y-1 pl-6">
            <li>
              <External href="https://public.yoda.uu.nl/geo/UU01/Y8GP93.html">Download R scripts and guidelines for analysing M-Tool data</External>
            </li>
          </ul>
        </div>

        <div>
          <Heading>How to cite M-Tool</Heading>
          <p className="mb-2">If you use M-Tool in your research, please cite:</p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              van den Broek, K. L., & Murken, L. (2027). <i>M-Tool: The mental model mapping tool</i> (Version 3.0) [Computer software]. Utrecht
              University.{" "}
              <External href="https://www.m-tool.org">https://www.m-tool.org</External>
            </li>
            <li>
              van den Broek, K. L., Klein, S. A., Luomba, J., & Fischer, H. (2021). Introducing M-Tool: A standardised and inclusive mental model
              mapping tool. <i>System Dynamics Review, 37</i>(4), 353–362. <External href="https://doi.org/10.1002/sdr.1698">https://doi.org/10.1002/sdr.1698</External>
            </li>
          </ul>
        </div>
      </Container>
    </Section>
  );
}

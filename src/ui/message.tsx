import { useEffect, useState } from "react";
import { type Sentence, plainText } from "#app/derive/sentence.ts";
import { SentenceView } from "#app/ui/sentence.tsx";

type Message = readonly Sentence[];

const textOf = (message: Message) => message.map(plainText).join("\n");

/** Other messages shown since the app came to the front. */
function useEarlier(message: Message): readonly Message[] {
  const [seen, setSeen] = useState<readonly Message[]>([message]);
  const text = textOf(message);
  if (seen.every((other) => textOf(other) !== text)) setSeen([...seen, message]);
  useEffect(() => {
    const forget = () => {
      if (document.visibilityState === "hidden") setSeen([]);
    };
    document.addEventListener("visibilitychange", forget);
    return () => document.removeEventListener("visibilitychange", forget);
  }, []);
  return seen.filter((other) => textOf(other) !== text);
}

function Sentences({ message }: { readonly message: Message }) {
  return message.map((sentence, index) => (
    // oxlint-disable-next-line react/no-array-index-key -- a sentence is identified by its place
    <SentenceView key={index} sentence={sentence} />
  ));
}

/** Earlier messages stay unseen in the same place, so a shorter one does not pull the page up. */
export function MessageView({ message }: { readonly message: Message }) {
  const earlier = useEarlier(message);
  return (
    <div className="message">
      <div>
        <Sentences message={message} />
      </div>
      {earlier.map((other) => (
        <div key={textOf(other)} className="held" aria-hidden inert>
          <Sentences message={other} />
        </div>
      ))}
    </div>
  );
}

"use client";

import { MessageCircleQuestionMark, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CHAT_LIMIT, type ChatAnswer, chatAnswer, type ChatGuide, type GuideLink, starters } from "@/lib/help/chat";
import { guideForPath } from "@/lib/help/page-guides";
import { helpChatAction, helpChatAiAction } from "./chat-actions";
import { ChatBody } from "./guide-body";

const linkClass =
  "inline-block rounded-sm py-1 text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type Turn = { id: number; question: string; answer: ChatAnswer | null };
type Props = {
  /** For practitioners: use the organization's AI when it has one. Everyone else always gets the built-in answers. */
  ai?: boolean;
};

/**
 * The help chat: how-to questions answered from the Help guides. The built-in
 * answers are found in the browser, so nothing typed is sent anywhere. Nothing
 * is saved: the conversation is gone when the page is reloaded.
 */
export function HelpChat(props: Props) {
  // Reading the address waits for the request, hence the Suspense.
  return (
    <Suspense fallback={null}>
      <Chat {...props} />
    </Suspense>
  );
}

/** The guide for a page. On a Help page, the one being read. */
const guideHere = (path: string) => /^\/help\/([a-z0-9-]+)$/.exec(path)?.[1] ?? guideForPath(path);

function Chat({ ai = false }: Props) {
  const ready = useMounted();
  const page = guideHere(usePathname() ?? "");
  const [open, setOpen] = useState(false);
  const [guides, setGuides] = useState<ChatGuide[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Whose AI answers. Undefined until known, so nobody types before being told where it goes. */
  const [provider, setProvider] = useState<string | null | undefined>(ai ? undefined : null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  /** Whether closing should put focus back on the button: not when the reader was elsewhere on the page. */
  const giveBack = useRef(false);

  const loaded = guides !== null && provider !== undefined;

  useEffect(() => {
    if (open) box.current?.focus();
    else if (giveBack.current) launcher.current?.focus();
    giveBack.current = false;
  }, [open]);

  const panel = useRef<HTMLDivElement>(null);
  const close = () => {
    giveBack.current = Boolean(panel.current?.contains(document.activeElement));
    setOpen(false);
  };

  // Escape closes the chat from anywhere on the page, unless something else on it used the key.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const other = e.target instanceof Element ? e.target.closest("dialog, [role=dialog]") : null;
      if (!other || other === panel.current) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // On a phone the chat covers the page, so make way for the one just opened.
  const followed = () => {
    if (window.matchMedia?.("(max-width: 639px)").matches) setOpen(false);
  };

  // Show the start of the newest answer, not the end of a long one.
  useEffect(() => {
    const newest = log.current?.querySelector<HTMLElement>("[data-turn]:last-of-type");
    if (newest && log.current) log.current.scrollTop = newest.offsetTop - 12;
  }, [turns, open]);

  const load = async () => {
    // The "Try again" button goes away, so keep focus in the chat.
    box.current?.focus();
    setFailed(false);
    try {
      const [list, name] = await Promise.all([
        guides ??
          fetch("/help/guides.json").then((r) => {
            if (!r.ok) throw new Error("The guides didn't load.");
            return r.json() as Promise<ChatGuide[]>;
          }),
        ai ? helpChatAiAction() : null,
      ]);
      setGuides(list);
      setProvider(name);
    } catch {
      setFailed(true);
    }
  };

  const show = () => {
    setOpen(true);
    if (!loaded) void load();
  };

  const send = async (text: string) => {
    const asked = text.replace(/\s+/g, " ").trim();
    if (!asked || busy || !guides || provider === undefined) return;
    const id = turns.length;
    setTurns((before) => [...before, { id, question: asked, answer: null }]);
    setQuestion("");
    setBusy(true);
    let answer = chatAnswer(guides, asked, page);
    if (provider && !["hello", "thanks", "results"].includes(answer.kind)) {
      const earlier = turns.filter((t) => t.answer?.kind !== "results").slice(-3).map((t) => t.question);
      // If the AI can't answer or be reached, the built-in answer stands.
      answer = (await helpChatAction(asked, earlier, page).catch(() => null)) ?? answer;
    }
    setTurns((before) => before.map((t) => (t.id === id ? { ...t, answer } : t)));
    setBusy(false);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(question);
  };

  return (
    <aside aria-label="Help chat" data-help-chat className="print:hidden">
      {open ? (
        <div
          ref={panel}
          role="dialog"
          aria-labelledby="help-chat-title"
          className="fixed inset-x-2 top-16 bottom-2 z-30 flex flex-col overflow-x-hidden overflow-y-auto rounded-xl border bg-card text-sm shadow-xl sm:top-auto sm:right-4 sm:bottom-4 sm:left-auto sm:h-[min(38rem,calc(100dvh-2rem))] sm:w-104"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 bg-ink py-2 pr-2 pl-4 text-white">
            <h2 id="help-chat-title" className="text-base font-semibold">
              Ask Help
            </h2>
            <button
              type="button"
              onClick={close}
              className="grid size-9 place-items-center rounded-md hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white"
            >
              <X aria-hidden="true" className="size-5" />
              <span className="sr-only">Close help chat</span>
            </button>
          </div>

          <div
            ref={log}
            role="log"
            aria-label="Conversation"
            tabIndex={0}
            className="relative min-h-40 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
          >
            <p>Ask how to do something in Talentz. Answers come from the Help guides.</p>
            {failed ? (
              <div className="space-y-2">
                <p>The guides couldn&apos;t be loaded. Check your connection.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  Try again
                </Button>
              </div>
            ) : null}
            {loaded && !turns.length ? (
              <ul aria-label="Questions to start with" className="flex flex-wrap gap-2">
                {starters(page, ai).map((s) => (
                  <li key={s}>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-auto min-h-9 py-1.5 text-left whitespace-normal"
                      onClick={() => {
                        box.current?.focus();
                        void send(s);
                      }}
                    >
                      {s}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {turns.map((t) => (
              <div key={t.id} data-turn className="space-y-3" data-testid="help-chat-turn">
                <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-primary px-3.5 py-2 break-words text-primary-foreground">
                  <span className="sr-only">You asked: </span>
                  {t.question}
                </p>
                {t.answer ? <Answer answer={t.answer} practitioner={ai} onFollow={followed} /> : <p className="text-muted-foreground">Looking through the guides…</p>}
              </div>
            ))}
          </div>

          <form onSubmit={submit} className="shrink-0 space-y-2 border-t p-3">
            <Label htmlFor="help-chat-question" className="sr-only">
              Your question for Help
            </Label>
            <div className="flex gap-2">
              <Input
                ref={box}
                id="help-chat-question"
                value={question}
                maxLength={CHAT_LIMIT}
                autoComplete="off"
                placeholder="For example: send a reminder"
                aria-describedby="help-chat-privacy"
                onChange={(e) => setQuestion(e.target.value)}
                className="h-10 text-base sm:text-sm"
              />
              <Button type="submit" size="icon-lg" busy={busy || !loaded}>
                <SendHorizontal aria-hidden="true" />
                <span className="sr-only">Send</span>
              </Button>
            </div>
            <p id="help-chat-privacy" role="status" className="text-xs text-muted-foreground">
              {provider
                ? `Your organization's AI (${provider}) gets your questions and writes the answers, which can be wrong. Leave out people's names. Talentz doesn't save the chat.`
                : provider === null
                  ? "What you type stays in your browser and isn't saved."
                  : failed
                    ? ""
                    : "Getting ready…"}
            </p>
          </form>
        </div>
      ) : (
        <Button
          ref={launcher}
          type="button"
          disabled={!ready}
          aria-haspopup="dialog"
          onClick={show}
          className="fixed right-4 bottom-4 z-30 size-12 rounded-full shadow-lg disabled:opacity-100 sm:h-11 sm:w-auto sm:px-5"
        >
          <MessageCircleQuestionMark aria-hidden="true" className="size-5" />
          <span className="sr-only sm:not-sr-only">Ask Help</span>
        </Button>
      )}
    </aside>
  );
}

function Answer({ answer, practitioner, onFollow }: { answer: ChatAnswer; practitioner: boolean; onFollow: () => void }) {
  if (answer.kind === "hello") return <p>Hello! What would you like to do? For example, “How do I invite people?”</p>;
  if (answer.kind === "thanks") return <p>You&apos;re welcome. Ask again any time.</p>;
  if (answer.kind === "none" || answer.kind === "results") {
    const figures = answer.kind === "results";
    return (
      <div className="space-y-2" data-testid="help-chat-none">
        <p>{figures ? "I only know how to use Talentz. I can't see anyone's scores or results." : "I couldn't find that in the guides. Try other words, or look through all of them."}</p>
        {figures ? null : <NewTab href="/help">See all guides</NewTab>}
        {practitioner ? (
          <p>
            For questions about your scores, use{" "}
            <Link href="/dashboard/ask" className={linkClass} onClick={onFollow}>
              Ask a question
            </Link>
            .
          </p>
        ) : null}
      </div>
    );
  }
  if (answer.kind === "ai") {
    return (
      <div className="space-y-3" data-testid="help-chat-answer">
        <ChatBody blocks={answer.blocks} />
        <GuideLinks links={answer.more} title="Check it in the guides" />
      </div>
    );
  }
  const { guide, part } = answer;
  return (
    <div className="space-y-3" data-testid="help-chat-answer">
      <p className="font-semibold">{part ? `${guide.title}: ${part.heading}` : guide.title}</p>
      <ChatBody blocks={answer.blocks} />
      <p className="flex flex-wrap gap-x-4">
        <NewTab href={`/help/${guide.slug}${part ? `#${part.id}` : ""}`}>Read the whole guide</NewTab>
        {practitioner && answer.open ? (
          <Link href={answer.open.href} className={linkClass} onClick={onFollow}>
            {answer.open.label}
          </Link>
        ) : null}
      </p>
      <GuideLinks links={answer.more} title="Not what you meant? Try" />
    </div>
  );
}

function NewTab({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} target="_blank" prefetch={false} className={linkClass}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

function GuideLinks({ links, title }: { links: GuideLink[]; title: string }) {
  if (!links.length) return null;
  return (
    <div className="border-t pt-2">
      <p className="text-muted-foreground">{title}</p>
      <ul>
        {links.map((g) => (
          <li key={g.slug}>
            <NewTab href={`/help/${g.slug}`}>{g.title}</NewTab>
          </li>
        ))}
      </ul>
    </div>
  );
}

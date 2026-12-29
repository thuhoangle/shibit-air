import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type Chat,
  type ChatProblem,
  ask,
  askAgain,
  isChatFull,
  startNewChat,
  stopAnswer,
  useChat,
} from "#app/chat.ts";
import type { ScreenProps } from "#app/screens/index.ts";
import "#app/styles/chat.css";
import { CloseIcon, SendIcon, StopIcon } from "#app/ui/icons.tsx";
import { Link } from "#app/ui/link.tsx";
import { isPageAtBottom, scrollPageToBottom } from "#app/ui/page-scroll.ts";
import { Screen } from "#app/ui/screen.tsx";
import { CHAT_LIMITS } from "#shared/chat.ts";

const PROBLEMS: Record<ChatProblem, string> = {
  "not-ready": "Chưa trò chuyện được vì API key của Claude còn thiếu hoặc không đúng.",
  rejected: "Claude không nhận câu này. Nếu cứ lặp lại, xem credit trong Claude Console.",
  refused: "Claude không trả lời câu này. Thử hỏi cách khác nhé.",
  busy: "Claude đang bận. Thử lại sau ít phút nhé.",
  failed: "Chưa trả lời được. Thử lại nhé.",
  "too-long": "Cuộc trò chuyện này dài quá rồi. Bấm “Chat mới” để hỏi tiếp.",
  offline: "Đang mất mạng. Có mạng rồi thử lại nhé.",
  "signed-out": "Bạn đã bị đăng xuất. Mở lại app để đăng nhập.",
};

const WAITING = { thinking: "Đang nghĩ…", "reading-health": "Đang xem số của bạn…" } as const;

const IDEAS = [
  "Tối qua mình ngủ thế nào?",
  "Tuần này tim mình có gì lạ không?",
  "Tối nay ăn gì cho nhẹ bụng?",
] as const;

function Welcome() {
  return (
    <div className="chat-welcome">
      <p className="sentence">Hỏi gì cũng được.</p>
      <p className="chat-privacy">
        Câu hỏi được gửi tới Claude của Anthropic. Khi cần, Claude xem thêm giấc ngủ, nhịp tim, nhịp
        thở, nhiệt độ da, oxy máu và bước chân của bạn, không xem lịch hay chu kỳ. App không lưu
        cuộc trò chuyện.
      </p>
      <div className="chat-ideas">
        {IDEAS.map((idea) => (
          <button key={idea} type="button" onClick={() => ask(idea)}>
            {idea}
          </button>
        ))}
      </div>
    </div>
  );
}

function Messages({ chat }: { readonly chat: Chat }) {
  const { messages, status, problem, isCut } = chat;
  return (
    <div className="chat-messages" role="log" aria-busy={status !== "idle"}>
      {messages.map(({ role, text }, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- messages are only added at the end
        <p key={index} className={`chat-message ${role}`}>
          <span className="visually-hidden">{role === "user" ? "Bạn: " : "Claude: "}</span>
          {text}
        </p>
      ))}
      {(status === "thinking" || status === "reading-health") && (
        <p className="chat-waiting">{WAITING[status]}</p>
      )}
      {isCut && <p className="chat-waiting">Câu trả lời dài quá nên bị ngắt ở đây.</p>}
      {problem && (
        <div className="chat-problem" role="alert">
          <p>{PROBLEMS[problem]}</p>
          <button type="button" className="button" onClick={askAgain}>
            Thử lại
          </button>
        </div>
      )}
      {isChatFull(chat) && (
        <p className="chat-waiting">Cuộc trò chuyện này dài quá rồi. Bấm “Chat mới” để hỏi tiếp.</p>
      )}
    </div>
  );
}

function Composer({ chat }: { readonly chat: Chat }) {
  const [text, setText] = useState("");
  const isAnswering = chat.status !== "idle";
  const canSend = text.trim() !== "" && !isChatFull(chat);
  const send = () => {
    if (isAnswering || !canSend) return;
    ask(text);
    setText("");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Enter also accepts a word from a Vietnamese keyboard, and on a phone it starts a new line.
    const isTyping = event.shiftKey || event.nativeEvent.isComposing;
    if (event.key !== "Enter" || isTyping || matchMedia("(pointer: coarse)").matches) return;
    event.preventDefault();
    send();
  };
  return (
    <form className="chat-composer" onSubmit={submit}>
      <textarea
        aria-label="Câu hỏi"
        placeholder="Nhắn cho Claude"
        rows={1}
        maxLength={CHAT_LIMITS.questionLength}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {isAnswering ? (
        <button type="button" className="chat-send" aria-label="Dừng" onClick={stopAnswer}>
          <StopIcon size={20} />
        </button>
      ) : (
        <button type="submit" className="chat-send" aria-label="Gửi" disabled={!canSend}>
          <SendIcon size={20} weight={2.4} />
        </button>
      )}
    </form>
  );
}

/** Follows the answer as it grows, unless the person has scrolled up to read. */
function useFollow(chat: Chat): void {
  const seen = useRef<Chat | null>(null);
  const isFollowing = useRef(true);
  useLayoutEffect(() => {
    if (seen.current === chat) return;
    const isAsked = seen.current?.messages.length !== chat.messages.length;
    seen.current = chat;
    if (chat.messages.length > 0 && (isAsked || isFollowing.current)) scrollPageToBottom();
  });
  useEffect(() => {
    const mark = () => {
      isFollowing.current = isPageAtBottom();
    };
    // The scroll event of a box does not bubble, so only capturing hears it from here.
    const options = { capture: true, passive: true };
    window.addEventListener("scroll", mark, options);
    return () => window.removeEventListener("scroll", mark, options);
  }, []);
}

export function ChatScreen({ health }: ScreenProps) {
  const chat = useChat();
  useFollow(chat);
  const isEmpty = chat.messages.length === 0;
  return (
    <Screen
      title="Trò chuyện"
      theme="chat"
      health={health}
      aside={
        <span className="chat-actions">
          {!isEmpty && (
            <button type="button" className="chat-new" onClick={startNewChat}>
              Chat mới
            </button>
          )}
          <Link to="/" className="icon-button" aria-label="Về Hôm nay">
            <CloseIcon size={22} weight={2.4} />
          </Link>
        </span>
      }
      notice={<></>}
      hero={isEmpty ? <Welcome /> : <Messages chat={chat} />}
    >
      <Composer chat={chat} />
    </Screen>
  );
}

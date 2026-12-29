import { useState } from "react";
import { type SavedChat, useSavedChats } from "#app/chat-history.ts";
import { forgetAllChats, forgetChat, openChat, useChat } from "#app/chat.ts";
import { DeleteIcon } from "#app/ui/icons.tsx";
import { useSheet } from "#app/ui/sheet.ts";

const TIME = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric", year: "numeric" });

type Group = { readonly name: string; readonly chats: SavedChat[] };

function byDay(saved: readonly SavedChat[]): readonly Group[] {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const names = new Map([
    [DAY.format(new Date()), "Hôm nay"],
    [DAY.format(yesterday), "Hôm qua"],
  ]);
  const groups: Group[] = [];
  for (const chat of saved) {
    const day = DAY.format(chat.savedAt);
    const name = names.get(day) ?? day;
    const last = groups.at(-1);
    if (last?.name === name) last.chats.push(chat);
    else groups.push({ name, chats: [chat] });
  }
  return groups;
}

type RowProps = {
  readonly chat: SavedChat;
  readonly isCurrent: boolean;
  readonly isAsking: boolean;
  readonly onOpen: () => void;
  readonly onAsk: () => void;
};

function Row({ chat, isCurrent, isAsking, onOpen, onAsk }: RowProps) {
  const { id, title, savedAt } = chat;
  return (
    <li className="saved-chat">
      <button
        type="button"
        className="saved-open"
        aria-current={isCurrent ? "true" : undefined}
        onClick={onOpen}
      >
        <span className="saved-title">{title}</span>
        <span className="saved-when">{TIME.format(savedAt)}</span>
      </button>
      {isAsking ? (
        <button type="button" className="saved-confirm" onClick={() => forgetChat(id)}>
          Xóa
        </button>
      ) : (
        <button type="button" className="saved-delete" aria-label={`Xóa: ${title}`} onClick={onAsk}>
          <DeleteIcon size={18} weight={1.7} />
        </button>
      )}
    </li>
  );
}

export function HistorySheet({ onClose }: { readonly onClose: () => void }) {
  const { dialog, isLeaving, leave } = useSheet();
  const saved = useSavedChats();
  const current = useChat().id;
  /** Deleting cannot be undone, so it takes a second tap. */
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <dialog
      ref={dialog}
      className={isLeaving ? "sheet history leaving" : "sheet history"}
      aria-labelledby="history-title"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onClose={onClose}
    >
      <header className="sheet-head">
        <div>
          <h2 id="history-title">Chat cũ</h2>
          <p>Chỉ lưu trên máy này</p>
        </div>
        <button type="button" className="sheet-done" onClick={leave}>
          Xong
        </button>
      </header>
      <div className="sheet-body">
        {saved.length === 0 && <p className="saved-none">Chưa có cuộc trò chuyện nào.</p>}
        {byDay(saved).map(({ name, chats }) => (
          <section key={name}>
            <h3>{name}</h3>
            <ul className="saved-chats">
              {chats.map((chat) => (
                <Row
                  key={chat.id}
                  chat={chat}
                  isCurrent={chat.id === current}
                  isAsking={asking === chat.id}
                  onOpen={() => {
                    openChat(chat.id);
                    leave();
                  }}
                  onAsk={() => setAsking(chat.id)}
                />
              ))}
            </ul>
          </section>
        ))}
        {saved.length > 1 && (
          <button
            type="button"
            className="saved-delete-all"
            onClick={() => (asking === "all" ? forgetAllChats() : setAsking("all"))}
          >
            {asking === "all" ? `Chạm lần nữa để xóa cả ${saved.length} cuộc` : "Xóa hết"}
          </button>
        )}
      </div>
    </dialog>
  );
}

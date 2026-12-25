import { APP_NAME } from "#shared/app-name.ts";

export function App() {
  return (
    <main className="waiting">
      <h1>{APP_NAME}</h1>
      <p>Các màn đang được ghép vào.</p>
    </main>
  );
}

import { Library, Panel } from "./Panel";
import { createRoot } from "react-dom/client";
import { MapEditor } from "./MapEditor";
import { useState, useEffect, useRef } from "react";
import { mount } from "./viewport";
import "./style.css";

function AssetEditor() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => mount(host.current!), []);
  return (
    <>
      <div className="relative flex min-h-0 flex-1">
        <Library />
        <div ref={host} className="relative min-w-0 flex-1">
          <small className="absolute bottom-5 left-5">
            左鍵旋轉　右鍵平移　滾輪縮放
          </small>
        </div>
        <Panel />
      </div>
      <footer>
        <span id="status" />
        　格距 1 公尺　 <span id="fps" />
      </footer>
    </>
  );
}
import { Files, loadProject } from "./Files";
const snapshot = document.getElementById("snapshot");
if (snapshot) loadProject(snapshot.textContent!);
function App() {
  const [map, setMap] = useState(!!snapshot);
  return (
    <main className="flex h-dvh flex-col">
      <header className="flex items-center gap-4">
        造景室
        <nav className="flex w-56 gap-1">
          <button aria-pressed={!map} onClick={() => setMap(false)}>
            資產工作區
          </button>
          <button aria-pressed={map} onClick={() => setMap(true)}>
            地圖生成
          </button>
        </nav>
        {map && (
          <div className="ml-auto">
            <Files />
          </div>
        )}
      </header>
      {map ? <MapEditor /> : <AssetEditor />}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

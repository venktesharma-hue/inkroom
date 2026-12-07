import { useEffect, useRef, useState } from "react";
import {
  Aperture,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  FileImage,
  ImagePlus,
  Layers3,
  Monitor,
  RotateCcw,
  ScanLine,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { presets, type Style } from "./styles";
import { shouldIsolate, isolateSubject } from "./isolate";

type Source = { pixels: ImageData; url: string; name: string; demo: boolean };
type Mode = "Keep" | "Auto" | "Remove";
const base = import.meta.env.BASE_URL;
function sliderPaint(value: number) {
  return {
    background: `linear-gradient(to right,var(--lime) ${value}%,#494d44 ${value}%)`,
  };
}
function Slider({
  name,
  value,
  set,
}: {
  name: string;
  value: number;
  set: (n: number) => void;
}) {
  return (
    <label className="control">
      <span>
        {name}
        <output>{value}%</output>
      </span>
      <input
        type="range"
        min="0"
        max="100"
        value={value}
        style={sliderPaint(value)}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
function surface(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx)
    throw Error("This browser could not allocate a full-resolution canvas.");
  return { canvas, ctx };
}
export default function App() {
  const [source, setSource] = useState<Source>(),
    [style, setStyle] = useState<Style>("pencil");
  const [detail, setDetail] = useState(65),
    [contrast, setContrast] = useState(45),
    [mode, setMode] = useState<Mode>("Keep"),
    [sensitivity, setSensitivity] = useState(50);
  const [result, setResult] = useState<{
    url: string;
    blob: Blob;
    key: string;
    source: Source;
  }>();
  const [pos, setPos] = useState(48),
    [status, setStatus] = useState("Opening sample…"),
    [error, setError] = useState(""),
    [uploading, setUploading] = useState(false),
    [drag, setDrag] = useState(false),
    [large, setLarge] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    loadTicket = useRef(0),
    expandButton = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const key = [style, detail, contrast, mode, sensitivity].join("-"),
    ready =
      result?.source === source &&
      result?.key === key &&
      !uploading &&
      !!result;
  const preset = presets.find((p) => p.id === style)!;
  async function openImage(input?: File) {
    const ticket = ++loadTicket.current;
    if (
      input &&
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/bmp",
      ].includes(input.type) &&
      !(/\.(jpe?g|png|webp|avif|bmp)$/i.test(input.name) && !input.type)
    ) {
      setError("Choose a JPG, PNG, WebP, AVIF or BMP image.");
      setUploading(false);
      return;
    }
    setUploading(true);
    setError("");
    const url = input ? URL.createObjectURL(input) : base + "sample.jpg";
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (ticket !== loadTicket.current) {
        if (input) URL.revokeObjectURL(url);
        return;
      }
      const { canvas, ctx } = surface(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      setSource({
        pixels,
        url,
        name: input?.name ?? "Alpine afterglow.jpg",
        demo: !input,
      });
      setMode(input ? "Auto" : "Keep");
      setPos(48);
    } catch {
      if (input) URL.revokeObjectURL(url);
      if (ticket === loadTicket.current)
        setError(
          "Could not decode the image at its original size. Try another file or free some memory.",
        );
    } finally {
      if (ticket === loadTicket.current) setUploading(false);
    }
  }
  useEffect(() => {
    void openImage();
    return () => {
      loadTicket.current++;
    };
  }, []);
  useEffect(
    () => () => {
      if (source && !source.demo) URL.revokeObjectURL(source.url);
    },
    [source],
  );
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );
  useEffect(() => {
    if (!source) return;
    let active = true,
      worker: Worker | undefined;
    const pixels = source.pixels;
    setResult(undefined);
    setStatus("Rendering…");
    setError("");
    function fail(err: unknown) {
      if (active) {
        setStatus("Render paused");
        setError(err instanceof Error ? err.message : String(err));
      }
      worker?.terminate();
    }
    async function render() {
      try {
        const remove =
          mode === "Remove" ||
          (mode === "Auto" && shouldIsolate(pixels, sensitivity));
        let mask: Uint8ClampedArray | undefined;
        if (remove) {
          setStatus("Isolating subject…");
          try {
            mask = await isolateSubject(pixels);
          } catch {
            throw Error(
              "Subject isolation failed. Check available memory and local model files, or select Keep to use the full photo.",
            );
          }
        }
        if (!active) return;
        setStatus("Rendering…");
        worker = new Worker(new URL("./render.worker.ts", import.meta.url), {
          type: "module",
        });
        worker.onerror = (e) =>
          fail(
            e.message || "The image worker stopped. Try freeing some memory.",
          );
        worker.onmessage = ({ data }) => {
          worker?.terminate();
          if (!active) return;
          if (data.error) {
            fail(data.error);
            return;
          }
          try {
            const { canvas, ctx } = surface(pixels.width, pixels.height);
            ctx.putImageData(
              new ImageData(data.pixels, pixels.width, pixels.height),
              0,
              0,
            );
            canvas.toBlob((blob) => {
              if (!active) return;
              if (!blob) {
                fail("PNG encoding failed. Try freeing some memory.");
                return;
              }
              setResult({
                url: URL.createObjectURL(blob),
                blob,
                key,
                source: source!,
              });
              setStatus(remove ? "Subject isolated" : "Ready");
            }, "image/png");
          } catch (e) {
            fail(e);
          }
        };
        worker.postMessage({
          pixels: pixels.data,
          width: pixels.width,
          height: pixels.height,
          controls: { style, detail, contrast },
          mask,
        });
      } catch (e) {
        fail(e);
      }
    }
    const timer = window.setTimeout(render, 90);
    return () => {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [source, style, detail, contrast, mode, sensitivity, key]);
  useEffect(() => {
    if (large) dialog.current?.showModal();
  }, [large]);
  function download() {
    if (!ready || !source || !result) return;
    const a = document.createElement("a");
    a.href = result.url;
    a.download = source.name.replace(/\.[^.]+$/, "") + "-" + style + ".png";
    a.click();
  }
  function comparison() {
    return (
      <div
        className="comparison"
        style={{
          aspectRatio: source
            ? source.pixels.width + "/" + source.pixels.height
            : "2/1",
        }}
      >
        {source && <img src={source.url} alt="Original photograph" />}
        {ready && (
          <img
            src={result!.url}
            alt={preset.name + " rendering"}
            style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
          />
        )}
        <span className="photoLabel before">Original</span>
        <span className="photoLabel after">{preset.name}</span>
        {ready && (
          <>
            <div className="divider" style={{ left: pos + "%" }}>
              <div>
                <ChevronLeft size={13} />
                <ChevronRight size={13} />
              </div>
            </div>
            <input
              className="compareRange"
              aria-label="Before and after comparison"
              type="range"
              min="0"
              max="100"
              value={pos}
              onChange={(e) => setPos(+e.target.value)}
            />
          </>
        )}
      </div>
    );
  }
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files")) setDrag(true);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files[0]) void openImage(e.dataTransfer.files[0]);
      }}
    >
      {drag && (
        <div className="drop" onDragLeave={() => setDrag(false)}>
          <ImagePlus /> Drop your photograph
        </div>
      )}
      <header>
        <div className="shell headerinner">
          <div className="brand">
            <span className="brandicon">
              <Layers3 size={23} strokeWidth={2.7} />
            </span>
            Inkroom<span className="brandperiod">.</span>
          </div>
          <div className="local">
            <i /> Local processing
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="intro">
          <div>
            <h1>
              Style studio<span>.</span>
            </h1>
            <p>Drop a photograph onto the canvas to get started.</p>
          </div>
          <button className="upload" onClick={() => file.current?.click()}>
            <ImagePlus size={17} />
            Upload image
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif,image/bmp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void openImage(f);
            }}
          />
        </div>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <div className="workspace">
          <section className="panel viewer">
            <div className="panelHead">
              <h2>
                <ScanLine />
                Canvas preview
              </h2>
              <button
                className="iconbtn"
                aria-label="Expand comparison"
                ref={expandButton}
                onClick={() => setLarge(true)}
              >
                <Expand size={17} />
              </button>
            </div>
            <div className="mat">{comparison()}</div>
            <div className="filemeta">
              <span>
                <FileImage size={15} />
                {source?.name ?? "Opening image"}
              </span>
              <span>
                {source && `${source.pixels.width} × ${source.pixels.height}`}
              </span>
            </div>
          </section>
          <aside className="panel adjustments">
            <div className="panelHead">
              <h2>
                <SlidersHorizontal />
                Adjustments
              </h2>
              <button
                className="iconbtn"
                title="Reset adjustments"
                aria-label="Reset adjustments"
                onClick={() => {
                  setDetail(65);
                  setContrast(45);
                  setSensitivity(50);
                  setMode(source?.demo ? "Keep" : "Auto");
                }}
              >
                <RotateCcw size={15} />
              </button>
            </div>
            <div className="knobs">
              <Slider name="Line detail" value={detail} set={setDetail} />
              <Slider name="Contrast" value={contrast} set={setContrast} />
              <div className="bgctrl">
                <h3>Background removal</h3>
                <div className="seg">
                  {(["Keep", "Auto", "Remove"] as const).map((m) => (
                    <button
                      key={m}
                      aria-pressed={mode === m}
                      onClick={() => setMode(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {mode === "Auto" && (
                  <Slider
                    name="Sensitivity"
                    value={sensitivity}
                    set={setSensitivity}
                  />
                )}
              </div>
            </div>
            <div className="export">
              <button disabled={!ready} onClick={download}>
                <Download size={17} />
                Download full-res PNG
              </button>
              <span role="status">
                {uploading
                  ? "Opening image…"
                  : ready
                    ? "Original resolution · Lossless PNG"
                    : status}
              </span>
            </div>
          </aside>
        </div>
        <section className="library">
          <div className="libhead">
            <h2>
              <Aperture size={20} />
              Style library
            </h2>
            <span>{presets.length} presets</span>
          </div>
          <div className="cards">
            {presets.map((p) => (
              <button
                key={p.id}
                className={"card " + (style === p.id ? "selected" : "")}
                aria-pressed={style === p.id}
                onClick={() => setStyle(p.id)}
              >
                <div className="thumb">
                  <img src={base + "presets/" + p.id + ".jpg"} alt="" />
                  {style === p.id && (
                    <span>
                      <Check size={13} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div className="cardtxt">
                  <small>{p.family}</small>
                  <strong>{p.name}</strong>
                </div>
              </button>
            ))}
          </div>
        </section>
        <footer>
          <span>
            <Monitor size={14} /> Images stay on this device
          </span>
          <a href={base + "SAMPLE.txt"}>Sample photo credits</a>
        </footer>
      </main>
      {large && (
        <dialog
          ref={dialog}
          onClose={() => {
            setLarge(false);
            expandButton.current?.focus();
          }}
        >
          <div className="panelHead">
            <h2>Canvas preview</h2>
            <button
              autoFocus
              className="iconbtn"
              onClick={() => dialog.current?.close()}
              aria-label="Close expanded view"
            >
              <X />
            </button>
          </div>
          <div className="mat">{comparison()}</div>
        </dialog>
      )}
    </div>
  );
}

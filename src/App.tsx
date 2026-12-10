import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  Film,
  FileImage,
  ImagePlus,
  Layers3,
  Monitor,
  RotateCcw,
  ScanLine,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { defaultPhotoSettings } from "./photo";
import { PhotoPanel } from "./PhotoPanel";
import { StyleLibrary } from "./StyleLibrary";
import { presets, type Style } from "./styles";
import { shouldIsolate, isolateSubject } from "./isolate";

const VideoStudio = lazy(() => import("./VideoStudio"));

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
        aria-label={name}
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
async function encodePixels(
  pixels: Uint8ClampedArray<ArrayBuffer>,
  width: number,
  height: number,
) {
  const { canvas, ctx } = surface(width, height);
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("PNG encoding failed."))),
      "image/png",
    ),
  );
}
const texturedStyles: Style[] = [
  "pencil",
  "crayon",
  "manga",
  "pastel",
  "ink",
  "water",
  "riso",
  "paper",
  "stars",
  "wood",
  "vhs",
  "cyan",
  "retro",
];
export default function App() {
  const [inVideo, setInVideo] = useState(
    () => window.location.hash === "#video",
  );
  const [visitedVideo, setVisitedVideo] = useState(inVideo);
  const [visitedPhoto, setVisitedPhoto] = useState(!inVideo);
  useEffect(() => {
    function changeWorkspace() {
      const video = window.location.hash === "#video";
      setInVideo(video);
      if (video) setVisitedVideo(true);
      else setVisitedPhoto(true);
      setDrag(false);
    }
    window.addEventListener("hashchange", changeWorkspace);
    return () => window.removeEventListener("hashchange", changeWorkspace);
  }, []);
  const [source, setSource] = useState<Source>(),
    [style, setStyle] = useState<Style>("pencil");
  const [photo, setPhoto] = useState(defaultPhotoSettings);
  const [photoOnly, setPhotoOnly] = useState(false);
  const [texture, setTexture] = useState(0);
  const [detail, setDetail] = useState(65),
    [contrast, setContrast] = useState(45),
    [strength, setStrength] = useState(100),
    [exporting, setExporting] = useState(false),
    [actualSize, setActualSize] = useState(false),
    [mode, setMode] = useState<Mode>("Keep"),
    [sensitivity, setSensitivity] = useState(50);
  const [result, setResult] = useState<{
    url: string;
    blob: Blob;
    histogram: number[];
    styleName: string;
    photoOnly: boolean;
    base?: { blob: Blob; url: string };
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
  const key = JSON.stringify([
      style,
      detail,
      contrast,
      mode,
      sensitivity,
      texture,
      photoOnly,
      photo,
    ]),
    ready =
      result?.source === source &&
      result?.key === key &&
      !uploading &&
      !!result;
  const preset = presets.find((p) => p.id === style)!;
  const shown = result && result.source === source ? result : undefined;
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
      setResult(undefined);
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
    if (!visitedPhoto) return;
    void openImage();
    return () => {
      loadTicket.current++;
    };
  }, [visitedPhoto]);
  useEffect(() => {
    if (inVideo) return;
    function paste(event: ClipboardEvent) {
      const image = Array.from(event.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith("image/"),
      );
      if (image) {
        event.preventDefault();
        void openImage(image);
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [inVideo]);
  useEffect(
    () => () => {
      if (source && !source.demo) URL.revokeObjectURL(source.url);
    },
    [source],
  );
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
      if (result?.base) URL.revokeObjectURL(result.base.url);
    },
    [result],
  );
  useEffect(() => {
    if (!source) return;
    let active = true,
      worker: Worker | undefined;
    const pixels = source.pixels;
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
          !photoOnly &&
          (mode === "Remove" ||
            (mode === "Auto" && shouldIsolate(pixels, sensitivity)));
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
        worker.onmessage = async ({ data }) => {
          worker?.terminate();
          if (!active) return;
          if (data.error) {
            fail(data.error);
            return;
          }
          try {
            const [blob, baseBlob] = await Promise.all([
              encodePixels(data.pixels, pixels.width, pixels.height),
              data.base
                ? encodePixels(data.base, pixels.width, pixels.height)
                : undefined,
            ]);
            if (!active) return;
            setResult({
              url: URL.createObjectURL(blob),
              blob,
              key,
              photoOnly,
              histogram: data.histogram,
              base: baseBlob
                ? { blob: baseBlob, url: URL.createObjectURL(baseBlob) }
                : undefined,
              styleName: photoOnly ? "Edited photo" : preset.name,
              source: source!,
            });
            setStatus(remove ? "Subject isolated" : "Ready");
          } catch (e) {
            fail(e);
          }
        };
        worker.postMessage({
          pixels: pixels.data,
          width: pixels.width,
          height: pixels.height,
          controls: { style, detail, contrast, texture },
          photo,
          photoOnly,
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
  }, [
    source,
    style,
    detail,
    contrast,
    mode,
    sensitivity,
    texture,
    photo,
    photoOnly,
    key,
  ]);
  useEffect(() => {
    if (large) dialog.current?.showModal();
  }, [large]);
  async function download() {
    if (!ready || !source || !result || exporting) return;
    setExporting(true);
    let temporary: string | undefined;
    try {
      let url = result.url;
      if (!result.photoOnly && strength < 100) {
        const { canvas, ctx } = surface(
          source.pixels.width,
          source.pixels.height,
        );
        if (result.base) {
          const developed = await createImageBitmap(result.base.blob);
          try {
            ctx.drawImage(developed, 0, 0);
          } finally {
            developed.close();
          }
        } else ctx.putImageData(source.pixels, 0, 0);
        if (strength > 0) {
          const layer = await createImageBitmap(result.blob);
          try {
            ctx.globalAlpha = strength / 100;
            ctx.drawImage(layer, 0, 0);
          } finally {
            layer.close();
          }
        }
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(Error("PNG encoding failed."))),
            "image/png",
          ),
        );
        url = temporary = URL.createObjectURL(blob);
      }
      const a = document.createElement("a");
      a.href = url;
      a.download =
        source.name.replace(/\.[^.]+$/, "") +
        "-" +
        (photoOnly ? "edited" : style) +
        (photoOnly || strength === 100 ? "" : "-" + strength) +
        ".png";
      a.click();
    } catch {
      setError("Could not export this blend. Free some memory and try again.");
    } finally {
      if (temporary) {
        const url = temporary;
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExporting(false);
    }
  }
  function comparison(zoomed = false) {
    return (
      <div
        className="comparison"
        style={{
          ...(zoomed && source
            ? { width: source.pixels.width, height: source.pixels.height }
            : {}),
          aspectRatio: source
            ? source.pixels.width + "/" + source.pixels.height
            : "2/1",
        }}
      >
        {source && (
          <img
            src={source.url}
            alt="Original photograph"
            style={
              shown && (shown.photoOnly || shown.base)
                ? { clipPath: `inset(0 ${100 - pos}% 0 0)` }
                : undefined
            }
          />
        )}
        {shown?.base && (
          <img
            className="previewLayer"
            src={shown.base.url}
            alt="Adjusted photograph"
            style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
          />
        )}
        {shown && (
          <img
            className="previewLayer"
            src={shown.url}
            alt={shown.styleName + " rendering"}
            style={{
              opacity: shown.photoOnly ? 1 : strength / 100,
              clipPath: `inset(0 0 0 ${pos}%)`,
            }}
          />
        )}
        <span className="photoLabel before">Original</span>
        <span className="photoLabel after">
          {shown?.styleName ?? (photoOnly ? "Edited photo" : preset.name)}
        </span>
        {shown && (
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
        if (inVideo) return;
        e.preventDefault();
        if (e.dataTransfer.types.includes("Files")) setDrag(true);
      }}
      onDrop={(e) => {
        if (inVideo) return;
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
          <nav className="studioNav" aria-label="Studio workspace">
            <a href="#photo" aria-current={!inVideo ? "page" : undefined}>
              <FileImage size={16} />
              Photo studio
            </a>
            <a href="#video" aria-current={inVideo ? "page" : undefined}>
              <Film size={16} />
              Video editor
            </a>
          </nav>
          <div className="local">
            <i /> Local processing
          </div>
        </div>
      </header>
      <main className="shell" hidden={inVideo}>
        <div className="intro">
          <div>
            <h1>
              Style studio<span>.</span>
            </h1>
            <p>Drop or paste a photograph to get started.</p>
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
                  setPhoto(defaultPhotoSettings);
                  setTexture(0);
                  setStrength(100);
                  setDetail(65);
                  setContrast(45);
                  setSensitivity(50);
                  setMode(source?.demo ? "Keep" : "Auto");
                }}
              >
                <RotateCcw size={15} />
              </button>
            </div>
            <div
              className="editMode seg"
              role="group"
              aria-label="Editing mode"
            >
              <button
                aria-pressed={!photoOnly}
                onClick={() => setPhotoOnly(false)}
              >
                Art styles
              </button>
              <button
                aria-pressed={photoOnly}
                onClick={() => setPhotoOnly(true)}
              >
                Photo editor
              </button>
            </div>
            {!photoOnly && (
              <div className="knobs">
                <Slider
                  name="Effect strength"
                  value={strength}
                  set={setStrength}
                />
                <Slider
                  name={style === "glass" ? "Pane detail" : "Line detail"}
                  value={detail}
                  set={setDetail}
                />
                <Slider name="Contrast" value={contrast} set={setContrast} />
                {texturedStyles.includes(style) && (
                  <Slider
                    name="Surface texture"
                    value={texture}
                    set={setTexture}
                  />
                )}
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
            )}
            {photoOnly ? (
              <PhotoPanel
                histogram={shown?.histogram}
                settings={photo}
                onChange={setPhoto}
              />
            ) : (
              <details className="photoDrawer">
                <summary>Photo adjustments</summary>
                <PhotoPanel
                  histogram={shown?.histogram}
                  settings={photo}
                  onChange={setPhoto}
                />
              </details>
            )}
            <div className="export">
              <button disabled={!ready || exporting} onClick={download}>
                <Download size={17} />
                Download full-res PNG
              </button>
              <span role="status">
                {exporting
                  ? "Preparing PNG..."
                  : uploading
                    ? "Opening image…"
                    : ready
                      ? "Original resolution · Lossless PNG"
                      : status}
              </span>
            </div>
          </aside>
        </div>
        <StyleLibrary
          style={photoOnly ? undefined : style}
          select={(s) => {
            setStyle(s);
            setPhotoOnly(false);
          }}
        />
        <footer>
          <span>
            <Monitor size={14} /> Images stay on this device
          </span>
          <a href="https://github.com/venktesharma-hue/inkroom">Source code</a>
          <a href={base + "SAMPLE.txt"}>Sample photo credits</a>
        </footer>
      </main>
      {visitedVideo && (
        <Suspense
          fallback={
            inVideo ? (
              <main className="shell loadingStudio" role="status">
                Opening video editor…
              </main>
            ) : null
          }
        >
          <VideoStudio active={inVideo} />
        </Suspense>
      )}
      {large && (
        <dialog
          aria-label="Expanded canvas preview"
          ref={dialog}
          onClose={() => {
            setLarge(false);
            setActualSize(false);
            expandButton.current?.focus();
          }}
        >
          <div className="panelHead">
            <h2>Canvas preview</h2>
            <div className="seg zoomOptions" aria-label="Preview zoom">
              <button
                aria-pressed={!actualSize}
                onClick={() => setActualSize(false)}
              >
                Fit
              </button>
              <button
                aria-pressed={actualSize}
                onClick={() => setActualSize(true)}
              >
                100%
              </button>
            </div>
            <button
              autoFocus
              className="iconbtn"
              onClick={() => dialog.current?.close()}
              aria-label="Close expanded view"
            >
              <X />
            </button>
          </div>
          <div className={"mat " + (actualSize ? "actualSize" : "")}>
            {comparison(actualSize)}
          </div>
        </dialog>
      )}
    </div>
  );
}

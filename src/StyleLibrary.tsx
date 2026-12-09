import { useState } from "react";
import { Aperture, Check, Search, Star, X } from "lucide-react";
import { presets, type Style } from "./styles";

const storageKey = "inkroom.favoriteStyles.v1";

function loadFavorites(): Style[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return presets
      .filter((p) => Array.isArray(saved) && saved.includes(p.id))
      .map((p) => p.id);
  } catch {
    return [];
  }
}

export function StyleLibrary({
  style,
  select,
}: {
  style?: Style;
  select: (style: Style) => void;
}) {
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<Style[]>(loadFavorites);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const term = query.trim().toLowerCase();
  const visible = presets.filter(
    (p) =>
      (!onlyFavorites || favorites.includes(p.id)) &&
      (p.name + " " + p.family).toLowerCase().includes(term),
  );
  function toggleFavorite(id: Style) {
    const next = favorites.includes(id)
      ? favorites.filter((s) => s !== id)
      : [...favorites, id];
    setFavorites(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Favorites still work for this session when storage is unavailable.
    }
  }
  return (
    <section className="library" aria-label="Style library">
      <div className="libhead">
        <h2>
          <Aperture size={20} />
          Style library
        </h2>
        <span aria-live="polite">
          {visible.length} {visible.length === 1 ? "preset" : "presets"}
        </span>
      </div>
      <div className="libraryTools">
        <div className="seg libraryTabs" aria-label="Preset collection">
          <button
            aria-pressed={!onlyFavorites}
            onClick={() => setOnlyFavorites(false)}
          >
            All styles
          </button>
          <button
            aria-pressed={onlyFavorites}
            onClick={() => setOnlyFavorites(true)}
          >
            Favorites ({favorites.length})
          </button>
        </div>
        <label className="presetSearch">
          <Search size={16} />
          <input
            aria-label="Search styles"
            placeholder="Search styles"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="cards">
        {visible.map((p) => {
          const favorite = favorites.includes(p.id);
          return (
            <div className="presetTile" key={p.id}>
              <button
                className={"card " + (style === p.id ? "selected" : "")}
                aria-pressed={style === p.id}
                onClick={() => select(p.id)}
              >
                <div className="thumb">
                  <img
                    src={import.meta.env.BASE_URL + "presets/" + p.id + ".jpg"}
                    alt=""
                  />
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
              <button
                className="favoriteButton"
                aria-label={"Favorite " + p.name}
                aria-pressed={favorite}
                title={favorite ? "Remove from favorites" : "Add to favorites"}
                onClick={() => toggleFavorite(p.id)}
              >
                <Star size={15} fill={favorite ? "currentColor" : "none"} />
              </button>
            </div>
          );
        })}
      </div>
      {visible.length === 0 && (
        <div className="libraryEmpty">
          <p>
            {onlyFavorites && favorites.length === 0
              ? "Star a style to save it here."
              : "No styles match your search."}
          </p>
          <button
            onClick={() => {
              setOnlyFavorites(false);
              setQuery("");
            }}
          >
            <X size={14} /> Show all styles
          </button>
        </div>
      )}
    </section>
  );
}

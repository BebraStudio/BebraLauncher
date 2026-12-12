import { useEffect, useState } from "react";
import { Plus, Trash2, ShieldCheck, UserRound, Image as ImageIcon } from "lucide-react";
import Skin3DPreview from "./Skin3DPreview";

type Skin = { id: string; name: string; model: "classic" | "slim"; width: number; height: number; createdAt: string; dataUrl: string };

export default function SkinManager() {
  const [skins, setSkins] = useState<Skin[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Локальные скины хранятся отдельно от папок Minecraft.");

  async function refresh() {
    setLoading(true);
    try {
      const items = await window.bebra.listSkins();
      setSkins(items);
      setSelected(current => items.some(item => item.id === current) ? current : items[0]?.id || "");
    } catch (error) { setMessage(`Не удалось загрузить библиотеку: ${String(error)}`); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  const active = skins.find(item => item.id === selected);

  async function selectSkin(id: string) {\n    setSelected(id);\n    try {\n      await window.bebra.setActiveSkinId({ id });\n      const item = skins.find(skin => skin.id === id);\n      setMessage(item ? `Скин «${item.name}» выбран для следующего запуска игры.` : "Активный скин выбран.");\n    } catch (error) { setMessage(String(error)); }\n  }\n\n  async function addSkin() {
    setBusy(true);
    try {
      const item = await window.bebra.importSkin();
      if (item) {
        setSkins(current => [...current, item]);
        setSelected(item.id);
        setMessage(`Скин «${item.name}» добавлен в библиотеку.`);
      }
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }

  async function changeModel(model: "classic" | "slim") {
    if (!active) return;
    try {
      const updated = await window.bebra.updateSkinModel({ id: active.id, model });
      setSkins(updated);
      setMessage(`Модель скина «${active.name}» изменена.`);
    } catch (error) { setMessage(String(error)); }
  }

  async function removeSkin() {
    if (!active || !window.confirm(`Удалить скин «${active.name}» из библиотеки?`)) return;
    try {
      const updated = await window.bebra.deleteSkin({ id: active.id });
      setSkins(updated);
      setSelected(updated[0]?.id || "");
      setMessage("Скин удалён из локальной библиотеки.");
    } catch (error) { setMessage(String(error)); }
  }

  return <section className="content-panel skin-manager">
    <div className="eyebrow">ПЕРСОНАЛИЗАЦИЯ</div>
    <div className="skin-heading"><div><h2>Скины</h2><p>Твоя коллекция скинов для Minecraft.</p></div>
      <button className="primary-small" onClick={() => void addSkin()} disabled={busy}><Plus size={15}/>{busy ? "ДОБАВЛЕНИЕ…" : "ДОБАВИТЬ PNG"}</button>
    </div>
    <div className="skin-layout">
      <div className="skin-preview-card">
        <div className="skin-preview-stage">
          {active ? <Skin3DPreview skin={active} onError={setMessage}/> :
            <div className="skin-no-preview"><UserRound size={46}/><span>Выбери или добавь скин</span></div>}
        </div>
        {active ? <>
          <b className="skin-active-name">{active.name}</b>
          <div className="skin-model-picker"><span>Модель рук</span>
            <button className={active.model === "classic" ? "selected" : ""} onClick={() => void changeModel("classic")}>Steve · Classic</button>
            <button className={active.model === "slim" ? "selected" : ""} onClick={() => void changeModel("slim")}>Alex · Slim</button>
          </div>
          <button className="secondary-button skin-delete" onClick={() => void removeSkin()}><Trash2 size={14}/> Удалить скин</button>
        </> : <p className="skin-hint">Поддерживаются PNG размером 64×64 и старые 64×32.</p>}
      </div>
      <div className="skin-library-card">
        <div className="skin-section-title"><b>Моя библиотека</b><span>{skins.length} скинов</span></div>
        {loading ? <div className="mod-empty">Загружаем библиотеку…</div> : skins.length ? <div className="skin-grid">
          {skins.map(item => <button key={item.id} className={`skin-tile ${selected === item.id ? "active" : ""}`} onClick={() => void selectSkin(item.id)}>
            <img src={item.dataUrl} alt=""/><span>{item.name}</span><small>{item.model === "slim" ? "Alex" : "Steve"}</small>
          </button>)}
        </div> : <div className="skin-empty"><ImageIcon size={28}/><b>Пока нет скинов</b><span>Добавь PNG-файл со своего компьютера.</span></div>}
      </div>
    </div>
    <div className="skin-connect-card">
      <div className="skin-connect-icon"><ShieldCheck size={21}/></div>
      <div><b>Применение на BebraCraft</b><p>3D-просмотр уже работает локально. Выбранный скин теперь сохраняется в лаунчере. Следующий шаг — подключить его к клиенту Minecraft через Bebra Skin Mod.</p></div>
      <span className="tag">СЛЕДУЮЩИЙ ЭТАП</span>
    </div>
    <div className="skin-message">{message}</div>
  </section>;
}

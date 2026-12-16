import { useEffect, useRef } from "react";
import { IdleAnimation, SkinViewer } from "skinview3d";

type SkinPreviewProps = {
  skin: { dataUrl: string; model: "classic" | "slim" } | undefined;
  onError: (message: string) => void;
};

export default function Skin3DPreview({ skin, onError }: SkinPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SkinViewer | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    const viewer = new SkinViewer({
      canvas,
      width: 320,
      height: 250,
      background: 0x14243a,
      zoom: 0.82,
      enableControls: true,
    });
    viewer.controls.enableRotate = true;
    viewer.controls.enableZoom = false;
    viewer.controls.enablePan = false;
    viewer.autoRotate = true;
    viewer.autoRotateSpeed = 0.7;
    viewer.animation = new IdleAnimation();
    viewerRef.current = viewer;

    const resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const width = Math.max(220, Math.floor(entry.contentRect.width));
      viewer.width = width;
      viewer.height = 250;
    });
    resizeObserver.observe(canvas.parentElement ?? canvas);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      viewer.dispose();
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !skin) return;
    viewer.loadSkin(skin.dataUrl, {
      model: skin.model === "slim" ? "slim" : "default",
    }).catch(error => onError(`Не удалось отобразить 3D-скин: ${String(error)}`));
  }, [skin?.dataUrl, skin?.model, onError]);

  return <canvas ref={canvasRef} className="skin-3d-canvas" aria-label="3D-модель персонажа Minecraft" />;
}

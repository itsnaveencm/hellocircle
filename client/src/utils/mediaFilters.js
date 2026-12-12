export const PRIVACY_FILTER_OPTIONS = [
  { id: 'none', label: 'No Filter', shortLabel: 'Off' },
  { id: 'blur', label: 'Soft Blur', shortLabel: 'Blur' },
  { id: 'visor', label: 'Privacy Visor', shortLabel: 'Visor' },
];

/**
 * Renders the local video stream onto an offscreen/preview canvas with the selected
 * client-side privacy filter ('blur' or 'visor'). Returns a stop() cleanup function.
 */
export function startCanvasFilterLoop({ videoEl, canvasEl, getFilterMode }) {
  if (!videoEl || !canvasEl) return () => {};
  const ctx = canvasEl.getContext('2d');
  if (!ctx) return () => {};

  let rafId = 0;
  let active = true;

  const drawFrame = () => {
    if (!active) return;

    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 480;
    if (canvasEl.width !== vw || canvasEl.height !== vh) {
      canvasEl.width = vw;
      canvasEl.height = vh;
    }

    const mode = getFilterMode?.() || 'none';
    ctx.save();
    ctx.clearRect(0, 0, vw, vh);

    if (videoEl.readyState >= 2) {
      if (mode === 'blur') {
        // Frosted privacy diffusion across background + soft face veil
        ctx.filter = 'blur(14px) saturate(1.1)';
        ctx.drawImage(videoEl, 0, 0, vw, vh);
        ctx.filter = 'none';

        // Subtle crisp center aura so movement stays natural while identity stays softened
        const grad = ctx.createRadialGradient(
          vw * 0.5,
          vh * 0.45,
          vw * 0.06,
          vw * 0.5,
          vh * 0.45,
          vw * 0.48
        );
        grad.addColorStop(0, 'rgba(20, 184, 166, 0.06)');
        grad.addColorStop(1, 'rgba(11, 14, 20, 0.45)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, vw, vh);
      } else if (mode === 'visor') {
        ctx.drawImage(videoEl, 0, 0, vw, vh);

        // Futuristic cyan/obsidian privacy visor mask across upper eye region
        const visorW = vw * 0.44;
        const visorH = vh * 0.14;
        const vx = (vw - visorW) / 2;
        const vy = vh * 0.31;
        const radius = visorH * 0.42;

        // Glow shadow
        ctx.shadowColor = 'rgba(34, 211, 238, 0.75)';
        ctx.shadowBlur = 18;

        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(vx, vy, visorW, visorH, radius);
        } else {
          ctx.rect(vx, vy, visorW, visorH);
        }

        const lensGrad = ctx.createLinearGradient(vx, vy, vx + visorW, vy + visorH);
        lensGrad.addColorStop(0, 'rgba(11, 14, 20, 0.96)');
        lensGrad.addColorStop(0.5, 'rgba(20, 184, 166, 0.88)');
        lensGrad.addColorStop(1, 'rgba(99, 102, 241, 0.92)');
        ctx.fillStyle = lensGrad;
        ctx.fill();

        ctx.lineWidth = Math.max(2, vw * 0.004);
        ctx.strokeStyle = '#22D3EE';
        ctx.stroke();

        // Specular highlight strip on visor
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(vx + visorW * 0.12, vy + visorH * 0.18, visorW * 0.76, visorH * 0.14);

        // Soft ambient edge vignette
        const vig = ctx.createRadialGradient(vw / 2, vh / 2, vw * 0.22, vw / 2, vh / 2, vw * 0.65);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(11,14,20,0.42)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, vw, vh);
      } else {
        ctx.drawImage(videoEl, 0, 0, vw, vh);
      }
    } else {
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(0, 0, vw, vh);
    }

    ctx.restore();
    rafId = requestAnimationFrame(drawFrame);
  };

  rafId = requestAnimationFrame(drawFrame);

  return () => {
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
  };
}

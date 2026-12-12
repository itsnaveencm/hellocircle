export const CHAT_EMOJIS = [
  '👋', '😊', '😂', '🔥', '✨', '🎉', '💜', '🩵',
  '🎧', '🎮', '☕', '🌍', '🎬', '🫶', '🙌', '🤩',
  '😎', '🥳', '🌙', '🌈', '💫', '👏', '🤝', '💬',
];

export const SAFE_GIF_CARDS = [
  {
    presetId: 'wave_hello',
    label: 'Hey there!',
    emoji: '👋✨',
    gradient: 'from-teal-500/30 to-cyan-500/20 border-cyan-400/40',
  },
  {
    presetId: 'good_vibes',
    label: 'Good Vibes Only',
    emoji: '🩵🌊',
    gradient: 'from-cyan-500/30 to-indigo-500/20 border-teal-400/40',
  },
  {
    presetId: 'mind_blown',
    label: 'Mind Blown',
    emoji: '🤯🚀',
    gradient: 'from-violet-500/30 to-cyan-500/20 border-violet-400/40',
  },
  {
    presetId: 'coffee_cheers',
    label: 'Coffee Cheers',
    emoji: '☕✨',
    gradient: 'from-amber-500/25 to-teal-500/20 border-amber-400/40',
  },
  {
    presetId: 'music_jam',
    label: 'Vibing to Music',
    emoji: '🎧🎵',
    gradient: 'from-indigo-500/30 to-teal-500/25 border-indigo-400/40',
  },
  {
    presetId: 'clap_gg',
    label: 'GG Well Played!',
    emoji: '👏🏆',
    gradient: 'from-emerald-500/30 to-cyan-500/20 border-emerald-400/40',
  },
];

/**
 * Resizes and compresses an uploaded image locally so it stays well within
 * the server's 280KB safe AI-moderated image limit.
 */
export function prepareSafeImageAttachment(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Please select a valid PNG, JPEG, WEBP, or GIF image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 520;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (dataUrl.length > 360000) {
          reject(new Error('Image is too large even after compression.'));
          return;
        }
        resolve({
          type: 'image',
          dataUrl,
          label: (file.name || 'Shared image').replace(/\.[^/.]+$/, '').slice(0, 60),
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const CHAT_EMOJIS = [
  '👋', '😊', '😂', '🔥', '✨', '🎉', '💜', '🩵',
  '🎧', '🎮', '☕', '🌍', '🎬', '🫶', '🙌', '🤩',
  '😎', '🥳', '🌙', '🌈', '💫', '👏', '🤝', '💬',
];

export const SAFE_GIF_CARDS = [
  {
    presetId: 'wave_hello',
    label: 'Hey there!',
    emoji: '👋',
    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
  },
  {
    presetId: 'good_vibes',
    label: 'Good Vibes Only',
    emoji: '✨',
    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
  },
  {
    presetId: 'mind_blown',
    label: 'Mind Blown',
    emoji: '🤯',
    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
  },
  {
    presetId: 'coffee_cheers',
    label: 'Coffee Cheers',
    emoji: '☕',
    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
  },
  {
    presetId: 'music_jam',
    label: 'Vibing to Music',
    emoji: '🎧',
    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
  },
  {
    presetId: 'clap_gg',
    label: 'Well Played!',
    emoji: '👏',
    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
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

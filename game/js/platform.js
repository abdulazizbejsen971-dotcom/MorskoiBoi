// Всё, чем отличаются браузер, Windows и Android.
const a = new URLSearchParams(location.search).get('app');
export const APP = a === 'pc' || a === 'android' ? a : 'web';
export const buzz = (p) => {
  try {
    navigator.vibrate?.(p);
  } catch {}
};
export const exit = () => window.close();
// Android вызывает window.__back() по кнопке «Назад»
export const onBack = (f) => (window.__back = f);

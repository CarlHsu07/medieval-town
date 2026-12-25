export function formatCloudAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return '此網址未列入 Firebase 授權網域（若您誤開了 Vercel 部署快照網址，請改用正式網址 https://medieval-town-one.vercel.app/ 登入）。';
    case 'auth/popup-closed-by-user':
      return '登入視窗已關閉，尚未完成 Google 帳號綁定。';
    case 'auth/cancelled-popup-request':
      return '已有進行中的登入視窗，請稍候或重新點擊一次。';
    case 'auth/popup-blocked':
      return '瀏覽器封鎖了彈出登入視窗，請允許彈窗或重新整理後再試。';
    case 'auth/network-request-failed':
      return '網路連線異常，請確認網路狀態後再嘗試登入。';
    default:
      return err instanceof Error ? err.message : '無法完成 Google 登入，請稍後再試。';
  }
}

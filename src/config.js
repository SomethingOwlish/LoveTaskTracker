// Два пользователя приложения. Доступ только этим e-mail.
// Чтобы добавить/сменить человека — правишь здесь И в firestore.rules.

// enka — ник на Enka.Network (enka.network/u/НИК). Профиль сам появится в
// «Билдах из Enka», а все игровые аккаунты в нём по умолчанию считаются этого
// человека (в приложении можно переназначить). Пусто — линкуется вручную там же.
export const USERS = {
  'argentummortis@gmail.com': { name: 'Совушка', avatar: 'owl', enka: '' },
  'arentakasi@gmail.com': { name: 'Гусик', avatar: 'goose', enka: 'arentakasi' },
};

export const ALLOWED_EMAILS = Object.keys(USERS);

// { ник Enka: email } — только у кого ник вписан
export const ENKA_OWNERS = Object.fromEntries(
  Object.entries(USERS).filter(([, u]) => u.enka).map(([email, u]) => [u.enka, email]),
);

// Удобные хелперы: найти второго человека, получить данные по email.
export function userByEmail(email) {
  if (!email) return null;
  return USERS[email.toLowerCase()] || null;
}

export function partnerEmail(email) {
  const e = (email || '').toLowerCase();
  return ALLOWED_EMAILS.find((x) => x !== e) || null;
}

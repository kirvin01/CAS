require('dotenv').config();
const { config } = require('./config');

async function main() {
  const token = config.telegram.botToken;
  if (!token) {
    console.error('Falta TELEGRAM_BOT_TOKEN en .env');
    process.exit(1);
  }

  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`).then((r) =>
    r.json()
  );
  console.log('Bot:', me.result?.username || me);

  const updates = await fetch(
    `https://api.telegram.org/bot${token}/getUpdates`
  ).then((r) => r.json());

  const chats = new Map();
  for (const u of updates.result || []) {
    const chat = u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat;
    if (chat?.id != null) {
      chats.set(String(chat.id), chat);
    }
  }

  if (chats.size === 0) {
    console.log(`
No hay chats aún.
1) Abre https://t.me/${me.result?.username || 'tu_bot'}
2) Pulsa Start / envía /start
3) Vuelve a ejecutar: npm run telegram:setup
`);
    return;
  }

  console.log('Chats detectados (usa uno como TELEGRAM_CHAT_ID):');
  for (const [id, chat] of chats) {
    console.log(`- ${id} | type=${chat.type} | title/user=${chat.title || chat.username || chat.first_name || ''}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

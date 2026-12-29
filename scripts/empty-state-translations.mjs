// The one line under the empty chat's heading.
const text = 'Type a task, or / for commands';

export const emptyStateTranslations = Object.fromEntries(
  Object.entries({
    ar: 'اكتب مهمة، أو / لعرض الأوامر',
    de: 'Aufgabe eingeben oder / für Befehle',
    es: 'Escribe una tarea, o / para ver los comandos',
    fa: 'یک کار بنویسید، یا / برای فرمان‌ها',
    fr: 'Saisissez une tâche, ou / pour les commandes',
    hi: 'कोई कार्य लिखें, या कमांड के लिए /',
    it: 'Scrivi un’attività, o / per i comandi',
    ja: 'タスクを入力するか、/ でコマンドを表示',
    pt: 'Digite uma tarefa, ou / para ver os comandos',
    ru: 'Введите задачу или / для команд',
    th: 'พิมพ์งาน หรือ / เพื่อดูคำสั่ง',
    zh: '输入任务，或键入 / 查看命令',
  }).map(([locale, translation]) => [locale, { [text]: translation }]),
);

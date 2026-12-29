// The live plan checklist in the conversation.
const keys = ['Plan · {0} of {1}', 'Done', 'In progress', 'Pending', 'Blocked'];

export const planChecklistTranslations = Object.fromEntries(
  Object.entries({
    ar: ['الخطة · {0} من {1}', 'تم', 'قيد التنفيذ', 'قيد الانتظار', 'متوقفة'],
    de: ['Plan · {0} von {1}', 'Erledigt', 'In Bearbeitung', 'Ausstehend', 'Blockiert'],
    es: ['Plan · {0} de {1}', 'Hecho', 'En curso', 'Pendiente', 'Bloqueado'],
    fa: ['برنامه · {0} از {1}', 'انجام شد', 'در حال انجام', 'در انتظار', 'مسدود'],
    fr: ['Plan · {0} sur {1}', 'Terminé', 'En cours', 'En attente', 'Bloqué'],
    hi: ['योजना · {1} में से {0}', 'पूरा', 'जारी', 'लंबित', 'रुका हुआ'],
    it: ['Piano · {0} di {1}', 'Fatto', 'In corso', 'In attesa', 'Bloccato'],
    ja: ['計画 · {0}/{1}', '完了', '進行中', '未着手', 'ブロック中'],
    pt: ['Plano · {0} de {1}', 'Concluído', 'Em andamento', 'Pendente', 'Bloqueado'],
    ru: ['План · {0} из {1}', 'Готово', 'Выполняется', 'Ожидает', 'Заблокировано'],
    th: ['แผน · {0} จาก {1}', 'เสร็จแล้ว', 'กำลังดำเนินการ', 'รอดำเนินการ', 'ติดขัด'],
    zh: ['计划 · {0}/{1}', '已完成', '进行中', '待处理', '受阻'],
  }).map(([locale, values]) => [
    locale,
    Object.fromEntries(keys.map((key, index) => [key, values[index]])),
  ]),
);

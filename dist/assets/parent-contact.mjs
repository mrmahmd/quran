// Parent → halaqa teacher on WhatsApp (parent-report.html).
// The number arrives from the parent-report function only after a valid iqama, already as 9665xxxxxxxx.

export const isWhatsappNumber = value => /^9665\d{8}$/.test(String(value ?? ''));

export function teacherMessage({ teacher, className, student }) {
  const who = String(student || '').trim();
  return [
    'السلام عليكم ورحمة الله وبركاته،',
    `الأستاذ ${String(teacher || '').trim()} حفظه الله،`,
    `أنا ولي أمر الطالب ${who}${className ? ` (حلقة ${className})` : ''}.`,
    'اطّلعت على تقرير ابني في منصة «يسّرناه»، وأودّ التواصل معكم بخصوصه.',
    'جزاكم الله خيرًا.',
  ].join('\n');
}

export function teacherWhatsappLink(teacher, student) {
  if (!teacher || !isWhatsappNumber(teacher.whatsapp)) return '';
  const text = teacherMessage({ teacher: teacher.name, className: teacher.class, student });
  return `https://wa.me/${teacher.whatsapp}?text=${encodeURIComponent(text)}`;
}

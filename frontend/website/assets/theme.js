// Civic Trust tokens (see ../stitch_zchutai_product_requirements_document/civic_trust/DESIGN.md)
tailwind.config = {
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#1E40AF', deep: '#1E3A8A', soft: '#EFF6FF', line: '#BFDBFE' },
        ink: { DEFAULT: '#0F172A', 2: '#1E293B', muted: '#475569', faint: '#64748B' },
        money: { DEFAULT: '#059669', 2: '#10B981', 3: '#34D399', soft: '#ECFDF5', line: '#A7F3D0', text: '#065F46', strong: '#047857' },
        warn: { DEFAULT: '#D97706', soft: '#FFFBEB', line: '#FDE68A', text: '#92400E' },
        canvas: '#F8FAFC',
        line: '#E2E8F0',
        fill: '#F1F5F9',
      },
      fontFamily: { sans: ['Rubik', 'system-ui', 'sans-serif'] },
      boxShadow: {
        l1: '0 2px 8px rgba(15,23,42,0.04)',
        l2: '0 8px 24px rgba(15,23,42,0.08)',
        phone: '0 30px 60px -20px rgba(15,23,42,0.35), 0 12px 24px -12px rgba(15,23,42,0.2)',
        glow: '0 4px 20px rgba(5,150,105,0.12)',
      },
    },
  },
};

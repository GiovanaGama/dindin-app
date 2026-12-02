-- Finais do Itaú LATAM Pass informados em 27/11/2026.
-- 1111 e 2222 são seus; 3333 e 4444 são do adicional (familiar) e não contam nos seus gastos.
INSERT INTO card_finals (id, institution, last4, holder, holder_name) VALUES
  ('itau-1111', 'itau', '1111', 'me', NULL),
  ('itau-2222', 'itau', '2222', 'me', NULL),
  ('itau-3333', 'itau', '3333', 'additional', 'Familiar'),
  ('itau-4444', 'itau', '4444', 'additional', 'Familiar');

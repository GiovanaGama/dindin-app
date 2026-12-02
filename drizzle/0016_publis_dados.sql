-- Receitas variáveis lançadas à mão viram publis (histórico separado, não contam como renda).
INSERT INTO publis (id, date, description, amount_cents, created_at)
  SELECT id, month || '-01', description, amount_cents, created_at FROM manual_incomes WHERE kind = 'variable';
--> statement-breakpoint
DELETE FROM manual_incomes WHERE kind = 'variable';

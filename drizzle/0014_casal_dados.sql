-- Sem integração automática com a conta: desfaz as marcações de "pago" feitas sozinhas.
UPDATE checklist_items SET paid_at = NULL, paid_source = NULL, paid_tx_id = NULL WHERE paid_source = 'auto';

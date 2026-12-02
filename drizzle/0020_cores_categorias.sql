-- Visual novo: categorias em tons pastel (a cor aparece nas barras do Início).
UPDATE categories SET color = CASE id
  WHEN 'mercado' THEN '#A8DCC4' WHEN 'alimentacao' THEN '#F7C59F' WHEN 'delivery' THEN '#F4A99B'
  WHEN 'pets' THEN '#D6C7B0' WHEN 'saude' THEN '#A9CFEF' WHEN 'farmacia' THEN '#B8E0E8'
  WHEN 'beleza' THEN '#F2A7BE' WHEN 'roupas' THEN '#D9B8E8' WHEN 'moradia' THEN '#F3DE8A'
  WHEN 'transporte' THEN '#A9CFEF' WHEN 'viagens' THEN '#C9B9F0' WHEN 'assinaturas' THEN '#F2A7BE'
  WHEN 'lazer' THEN '#F7C59F' WHEN 'educacao' THEN '#A8DCC4' WHEN 'trabalho' THEN '#C9B9F0'
  WHEN 'impostos' THEN '#D6C7B0' WHEN 'outros' THEN '#D8CDD2' ELSE color END;

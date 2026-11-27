-- V23: Seed menu categories, dishes with images, and branch availability

INSERT INTO menu_categories (name, is_active, sort_order) VALUES
  ('Khai vị', true, 1),
  ('Món chính', true, 2),
  ('Lẩu & Nướng', true, 3),
  ('Tráng miệng', true, 4),
  ('Đồ uống', true, 5)
ON CONFLICT DO NOTHING;

-- Khai vị (category 1)
INSERT INTO menu_items (code, name, description, unit, base_price, category_id, is_active, image_url, needs_kitchen, station, created_at, updated_at) VALUES
  ('KV01', 'Gỏi cuốn tôm thịt', 'Tôm thịt cuốn rau sống bánh tráng mỏng chấm tương đậu đậm đà', 'Đĩa', 65000, (SELECT id FROM menu_categories WHERE name='Khai vị' LIMIT 1), true, '/images/menu/KV01.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('KV02', 'Chả giò giòn rụm', 'Chả giò truyền thống nhân thịt tôm nấm mèo giòn tan', 'Đĩa', 75000, (SELECT id FROM menu_categories WHERE name='Khai vị' LIMIT 1), true, '/images/menu/KV02.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('KV03', 'Nộm hoa chuối tai heo', 'Hoa chuối thái mỏng tai heo giòn sần sật lạc rang thơm lừng', 'Đĩa', 85000, (SELECT id FROM menu_categories WHERE name='Khai vị' LIMIT 1), true, '/images/menu/KV03.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('KV04', 'Súp cua măng tây', 'Súp cua biển nấu măng tây thanh ngọt dịu nhẹ', 'Bát', 60000, (SELECT id FROM menu_categories WHERE name='Khai vị' LIMIT 1), true, '/images/menu/KV04.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('KV05', 'Bún đậu mắm tôm', 'Đậu mơ rán giòn chả cốm nem rán cùng mắm tôm dậy mùi', 'Mẹt', 95000, (SELECT id FROM menu_categories WHERE name='Khai vị' LIMIT 1), true, '/images/menu/KV05.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('KV06', 'Bánh xèo miền Tây', 'Vỏ giòn rụm màu nghệ nhân tôm thịt giá đỗ cuốn rau rừng', 'Chiếc', 80000, (SELECT id FROM menu_categories WHERE name='Khai vị' LIMIT 1), true, '/images/menu/KV06.jpg', true, 'KITCHEN', NOW(), NOW())
ON CONFLICT (code) DO NOTHING;

-- Món chính (category 2)
INSERT INTO menu_items (code, name, description, unit, base_price, category_id, is_active, image_url, needs_kitchen, station, created_at, updated_at) VALUES
  ('MC01', 'Phở bò Hà Nội', 'Nước dùng ninh xương 12 tiếng bánh phở mềm thơm mùi gừng quế', 'Bát', 90000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC01.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC02', 'Bún chả Hàng Mành', 'Chả viên than hoa chả miếng thơm lừng cùng nước chấm ấm đu đủ cà rốt', 'Phần', 95000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC02.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC03', 'Cơm gà Hải Nam', 'Cơm nấu nước luộc gà dẻo thơm thịt gà ta dai ngọt chấm sốt gừng', 'Đĩa', 110000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC03.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC04', 'Cá kho tộ', 'Cá tươi kho nước màu dừa tiêu sọ thịt ba chỉ béo ngậy đậm đà', 'Niêu', 125000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC04.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC05', 'Bò lúc lắc khoai tây', 'Thịt bò thăn mềm ướp sốt tiêu đen xào ớt chuông hành tây', 'Đĩa', 185000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC05.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC06', 'Sườn nướng mật ong', 'Sườn non tẩm ướp mật ong hoa nhãn nướng than hoa vàng óng', 'Đĩa', 160000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC06.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC07', 'Bề bề rang muối', 'Bề bề tươi sống rang muối hạt giòn rụm vỏ ngọt thịt', 'Đĩa', 210000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC07.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC08', 'Mực xào cần tỏi', 'Mực ống tươi giòn ngọt xào cần tây tỏi tây thanh nhẹ', 'Đĩa', 150000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC08.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC09', 'Cơm chiên hải sản', 'Cơm chiên hạt tơi vàng cùng tôm sú mực giòn và trứng gà ta', 'Đĩa', 105000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC09.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('MC10', 'Rau muống xào tỏi', 'Rau muống non xanh mướt xào tỏi đập dập thơm lừng', 'Đĩa', 50000, (SELECT id FROM menu_categories WHERE name='Món chính' LIMIT 1), true, '/images/menu/MC10.jpg', true, 'KITCHEN', NOW(), NOW())
ON CONFLICT (code) DO NOTHING;

-- Lẩu & Nướng (category 3)
INSERT INTO menu_items (code, name, description, unit, base_price, category_id, is_active, image_url, needs_kitchen, station, created_at, updated_at) VALUES
  ('LN01', 'Lẩu hải sản chua cay', 'Nồi lẩu đậm vị sả ớt đầy đặn tôm mực nghêu tươi và rau nấm', 'Nồi', 380000, (SELECT id FROM menu_categories WHERE name='Lẩu & Nướng' LIMIT 1), true, '/images/menu/LN01.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('LN02', 'Lẩu gà sườn sụn nấm', 'Nước dùng gà nấm ngọt thanh cùng sườn sụn giòn sần sật', 'Nồi', 350000, (SELECT id FROM menu_categories WHERE name='Lẩu & Nướng' LIMIT 1), true, '/images/menu/LN02.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('LN03', 'Bún riêu cua bắp bò', 'Riêu cua đồng thơm béo giấm bỗng chua dịu ăn kèm bắp bò chần', 'Bát', 85000, (SELECT id FROM menu_categories WHERE name='Lẩu & Nướng' LIMIT 1), true, '/images/menu/LN03.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('LN04', 'Bò nướng tảng sốt tiêu', 'Thịt bò nướng than hoa mềm mọng ăn cùng xốt tiêu đen thơm nồng', 'Đĩa', 280000, (SELECT id FROM menu_categories WHERE name='Lẩu & Nướng' LIMIT 1), true, '/images/menu/LN04.jpg', true, 'KITCHEN', NOW(), NOW()),
  ('LN05', 'Bạch tuộc nướng sa tế', 'Bạch tuộc nướng thơm cay sa tế giữ trọn độ giòn ngọt tự nhiên', 'Đĩa', 175000, (SELECT id FROM menu_categories WHERE name='Lẩu & Nướng' LIMIT 1), true, '/images/menu/LN05.jpg', true, 'KITCHEN', NOW(), NOW())
ON CONFLICT (code) DO NOTHING;

-- Tráng miệng (category 4)
INSERT INTO menu_items (code, name, description, unit, base_price, category_id, is_active, image_url, needs_kitchen, station, created_at, updated_at) VALUES
  ('TM01', 'Chè khúc bạch hạnh nhân', 'Khúc bạch phô mai mềm mịn nhãn ngọt nước đường phèn thanh mát', 'Bát', 45000, (SELECT id FROM menu_categories WHERE name='Tráng miệng' LIMIT 1), true, '/images/menu/TM01.jpg', false, 'BAR', NOW(), NOW()),
  ('TM02', 'Bánh flan caramel', 'Bánh flan mềm tan trong miệng đẫm sốt cà phê caramel thơm lừng', 'Chiếc', 40000, (SELECT id FROM menu_categories WHERE name='Tráng miệng' LIMIT 1), true, '/images/menu/TM02.jpg', false, 'BAR', NOW(), NOW()),
  ('TM03', 'Kem dừa Savoris', 'Kem dừa béo ngậy đựng trong quả dừa non cùng dừa khô và lạc rang', 'Quả', 50000, (SELECT id FROM menu_categories WHERE name='Tráng miệng' LIMIT 1), true, '/images/menu/TM03.jpg', false, 'BAR', NOW(), NOW())
ON CONFLICT (code) DO NOTHING;

-- Đồ uống (category 5, BAR)
INSERT INTO menu_items (code, name, description, unit, base_price, category_id, is_active, image_url, needs_kitchen, station, created_at, updated_at) VALUES
  ('DU01', 'Trà chanh hoa cúc', 'Trà xanh ủ lạnh thơm mùi hoa cúc thanh mát giải nhiệt', 'Ly', 35000, (SELECT id FROM menu_categories WHERE name='Đồ uống' LIMIT 1), true, '/images/menu/DU01.jpg', false, 'BAR', NOW(), NOW()),
  ('DU02', 'Cà phê sữa đá Sài Gòn', 'Cà phê Robusta pha phin đậm vị hòa quyện sữa đặc ngọt béo', 'Ly', 40000, (SELECT id FROM menu_categories WHERE name='Đồ uống' LIMIT 1), true, '/images/menu/DU02.jpg', false, 'BAR', NOW(), NOW()),
  ('DU03', 'Nước cam vắt tươi', 'Cam sành vắt nguyên chất ngọt thanh giàu vitamin C tự nhiên', 'Ly', 50000, (SELECT id FROM menu_categories WHERE name='Đồ uống' LIMIT 1), true, '/images/menu/DU03.jpg', false, 'BAR', NOW(), NOW()),
  ('DU04', 'Sinh tố bơ sáp', 'Bơ sáp Đắk Lắk xay cùng sữa tươi ngậy béo thơm ngon', 'Ly', 55000, (SELECT id FROM menu_categories WHERE name='Đồ uống' LIMIT 1), true, '/images/menu/DU04.jpg', false, 'BAR', NOW(), NOW()),
  ('DU05', 'Trà đào cam sả', 'Trà ủ sả thơm dịu cùng đào miếng giòn ngọt tươi mát', 'Ly', 45000, (SELECT id FROM menu_categories WHERE name='Đồ uống' LIMIT 1), true, '/images/menu/DU05.jpg', false, 'BAR', NOW(), NOW()),
  ('DU06', 'Bia tươi Hà Nội', 'Bia mát lạnh hảo hạng tươi ngon sảng khoái', 'Chai', 35000, (SELECT id FROM menu_categories WHERE name='Đồ uống' LIMIT 1), true, '/images/menu/DU06.jpg', false, 'BAR', NOW(), NOW())
ON CONFLICT (code) DO NOTHING;

-- Gán tất cả món ăn cho 4 chi nhánh (CN01, CN02, CN03, CN04)
INSERT INTO branch_menu_items (branch_id, menu_item_id, price, is_available, offered)
SELECT b.id, m.id, m.base_price, true, true
FROM branches b
CROSS JOIN menu_items m
ON CONFLICT (branch_id, menu_item_id) DO NOTHING;

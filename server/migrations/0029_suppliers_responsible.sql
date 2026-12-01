-- Ответственный поставщика: ссылка на пользователя (users.id), как в клиентах и
-- взаимодействиях. Раньше у поставщика такого поля не было, поэтому существующие
-- записи привязываются к пользователю minich — других значений у них нет.
ALTER TABLE suppliers ADD COLUMN responsible_user_id TEXT;

UPDATE suppliers
   SET responsible_user_id = (SELECT id FROM users WHERE login = 'minich')
 WHERE responsible_user_id IS NULL;

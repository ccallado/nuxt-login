WITH settings_item AS (
	SELECT id, is_group_two
	FROM "navigation_menu"
	WHERE parent_id IS NULL
	  AND direccion = '/admin/settings'
	ORDER BY id
	LIMIT 1
),
pages_item AS (
	SELECT menu.display_order
	FROM "navigation_menu" AS menu
	CROSS JOIN settings_item
	WHERE menu.parent_id = settings_item.id
	  AND menu.direccion = '/admin/paginas'
	ORDER BY menu.display_order, menu.id
	LIMIT 1
)
INSERT INTO "navigation_menu" (
	etiqueta,
	icon,
	direccion,
	obj_req,
	act_req,
	var_req,
	parent_id,
	is_group_two,
	display_order
)
SELECT
	'Editar menú',
	'i-lucide-list-tree',
	'/admin/settings/navigation',
	'ADMIN',
	'01',
	NULL,
	settings_item.id,
	settings_item.is_group_two,
	COALESCE(
		(SELECT pages_item.display_order + 1 FROM pages_item),
		(SELECT COALESCE(MAX(menu.display_order), 0) + 1
		 FROM "navigation_menu" AS menu
		 WHERE menu.parent_id = settings_item.id)
	)
FROM settings_item
WHERE NOT EXISTS (
	SELECT 1
	FROM "navigation_menu"
	WHERE direccion = '/admin/settings/navigation'
);

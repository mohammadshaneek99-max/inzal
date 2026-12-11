-- Hide catalogue weapons that are not in the owner's Metro list (no pictures, not sold in Metro).
-- Rollback: set is_active = true for the same keys.
update public.metro_items set is_active = false
 where key in ('m16a4','mk47','ump45','tommy','pp19','kar98k','mosin','mini14','vss','dp28','s1897','s686');

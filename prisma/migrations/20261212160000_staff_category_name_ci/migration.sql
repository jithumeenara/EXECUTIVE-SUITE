-- Staff category names are unique without regard to case ("Gunman" and "gunman" are one category).
-- Not expressible in schema.prisma; the app checks first and treats a P2002 from here as "already in the list".
CREATE UNIQUE INDEX "staff_categories_name_lower_key" ON "staff_categories" (lower("name"));

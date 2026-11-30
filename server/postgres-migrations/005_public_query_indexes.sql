CREATE INDEX skills_sort_order_idx ON skills (sort_order, category, name);
CREATE INDEX education_sort_order_idx ON education (sort_order, id);
CREATE INDEX research_publication_order_idx ON research (published, sort_order, id);
CREATE INDEX achievements_publication_order_idx ON achievements (published, id DESC);

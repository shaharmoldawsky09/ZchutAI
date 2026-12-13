-- Waitlist only. Documents and wizard answers never reach the server.
CREATE TABLE IF NOT EXISTS waitlist (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email      text NOT NULL UNIQUE CHECK (char_length(email) <= 254),
  name       text NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
  segment    text NOT NULL CHECK (segment IN ('reserve', 'family', 'both')),
  created_at timestamptz NOT NULL DEFAULT now()
);

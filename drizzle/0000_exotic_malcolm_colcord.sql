CREATE TABLE `agenda_holidays` (
	`d` text NOT NULL,
	`kind` text NOT NULL,
	`n` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`d`, `kind`)
);
--> statement-breakpoint
CREATE TABLE `agenda_items` (
	`id` text PRIMARY KEY NOT NULL,
	`n` text NOT NULL,
	`t` text NOT NULL,
	`c` text NOT NULL,
	`pe` text,
	`v` integer NOT NULL,
	`day` integer,
	`rule` text NOT NULL,
	`fr` text NOT NULL,
	`s` text,
	`e` text,
	`mo` text,
	`np` integer,
	`kw` text,
	`rw` text,
	`off` integer,
	`position` integer DEFAULT 0 NOT NULL,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agenda_occurrences` (
	`key` text PRIMARY KEY NOT NULL,
	`s` text,
	`d` text,
	`v` integer,
	`tx` text,
	`cr` integer,
	`ids` text,
	`value_override` integer,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `api_tokens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_tokens_name_unique` ON `api_tokens` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `api_tokens_hash_unique` ON `api_tokens` (`hash`);--> statement-breakpoint
CREATE TABLE `budgets` (
	`ym` text NOT NULL,
	`category` text NOT NULL,
	`v` integer NOT NULL,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`ym`, `category`)
);
--> statement-breakpoint
CREATE TABLE `cards` (
	`id` text PRIMARY KEY NOT NULL,
	`s` text NOT NULL,
	`v` integer NOT NULL,
	`n` integer NOT NULL,
	`d` text NOT NULL,
	`c` text NOT NULL,
	`m` integer,
	`e` text,
	`x` text,
	`vh` text,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`n` text NOT NULL,
	`t` text NOT NULL,
	`g` text NOT NULL,
	`c` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_n_t` ON `categories` (`n`,`t`);--> statement-breakpoint
CREATE TABLE `devs` (
	`id` text PRIMARY KEY NOT NULL,
	`w` text NOT NULL,
	`d` text,
	`t` text NOT NULL,
	`v` integer NOT NULL,
	`s` text,
	`ps` text,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `loan_aportes` (
	`id` text PRIMARY KEY NOT NULL,
	`d` text NOT NULL,
	`v` integer NOT NULL,
	`s` text,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `loan_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`d` text NOT NULL,
	`v` integer NOT NULL,
	`s` text,
	`ps` text,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`t` integer NOT NULL,
	`n` text NOT NULL,
	`a` text,
	`b` text,
	`x` text,
	`app` text
);
--> statement-breakpoint
CREATE TABLE `receivables` (
	`id` text PRIMARY KEY NOT NULL,
	`w` text NOT NULL,
	`s` text,
	`v` integer NOT NULL,
	`c` text,
	`k` text,
	`m` integer,
	`d` text,
	`e` text,
	`n` integer,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`d` text NOT NULL,
	`s` text DEFAULT '' NOT NULL,
	`t` text NOT NULL,
	`c` text NOT NULL,
	`v` integer NOT NULL,
	`pe` text,
	`fp` text,
	`it` text,
	`hc` text,
	`dv` text,
	`nt` text,
	`h` integer,
	`sd` integer,
	`rw` text,
	`ag` text,
	`p` text,
	`ps` text,
	`pv` integer,
	`extra` text,
	`rev` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tx_d` ON `transactions` (`d`);--> statement-breakpoint
CREATE INDEX `tx_c` ON `transactions` (`c`);--> statement-breakpoint
CREATE INDEX `tx_ps` ON `transactions` (`ps`);--> statement-breakpoint
CREATE INDEX `tx_rw` ON `transactions` (`rw`);
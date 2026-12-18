use sqlx::{sqlite::SqlitePoolOptions, SqlitePool};

pub async fn init_pool(database_url: &str) -> Result<SqlitePool, sqlx::Error> {
    let pool = SqlitePoolOptions::new()
        .max_connections(10)
        .connect(database_url)
        .await?;

    run_migrations(&pool).await?;
    Ok(pool)
}

pub async fn run_migrations(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    let stmts = [
        "PRAGMA foreign_keys = ON;",
        "CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            display_name TEXT NOT NULL,
            password_hash TEXT,
            elo INTEGER NOT NULL DEFAULT 1000,
            streak INTEGER NOT NULL DEFAULT 0,
            wins INTEGER NOT NULL DEFAULT 0,
            losses INTEGER NOT NULL DEFAULT 0,
            vacation_passes INTEGER NOT NULL DEFAULT 0,
            completed_challenges INTEGER NOT NULL DEFAULT 0,
            is_guest INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );",
        "CREATE TABLE IF NOT EXISTS rooms (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            invite_code TEXT NOT NULL UNIQUE,
            owner_id TEXT NOT NULL,
            max_members INTEGER NOT NULL DEFAULT 20,
            weekly_pot_points INTEGER NOT NULL DEFAULT 0,
            weekend_votes_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
        );",
        "CREATE TABLE IF NOT EXISTS room_members (
            room_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'member',
            joined_at TEXT NOT NULL,
            PRIMARY KEY (room_id, user_id)
        );",
        "CREATE TABLE IF NOT EXISTS shared_alarms (
            id TEXT PRIMARY KEY,
            room_id TEXT NOT NULL,
            title TEXT NOT NULL,
            hour INTEGER NOT NULL,
            minute INTEGER NOT NULL,
            repeat_days_json TEXT NOT NULL,
            timezone_mode TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            sound TEXT NOT NULL,
            fade_in_secs INTEGER NOT NULL DEFAULT 15,
            lock_window_minutes INTEGER NOT NULL DEFAULT 30,
            race_timeout_minutes INTEGER NOT NULL DEFAULT 15,
            wake_up_check_minutes INTEGER,
            missions_json TEXT NOT NULL,
            loser_rule_json TEXT NOT NULL,
            punishments_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );",
        "CREATE TABLE IF NOT EXISTS races (
            id TEXT PRIMARY KEY,
            room_id TEXT NOT NULL,
            alarm_id TEXT NOT NULL,
            started_at TEXT NOT NULL,
            deadline_at TEXT NOT NULL,
            finished_at TEXT,
            loser_rule_json TEXT NOT NULL,
            is_simulation INTEGER NOT NULL DEFAULT 0,
            participants_json TEXT NOT NULL
        );",
        "CREATE TABLE IF NOT EXISTS punishments (
            id TEXT PRIMARY KEY,
            room_id TEXT NOT NULL,
            race_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            username TEXT NOT NULL,
            config_json TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT,
            resolved_at TEXT
        );",
        "CREATE TABLE IF NOT EXISTS room_messages (
            id TEXT PRIMARY KEY,
            room_id TEXT NOT NULL,
            user_id TEXT,
            username TEXT NOT NULL,
            kind TEXT NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL
        );",
        "CREATE TABLE IF NOT EXISTS friendships (
            id TEXT PRIMARY KEY,
            user_a TEXT NOT NULL,
            user_b TEXT NOT NULL,
            requester_id TEXT NOT NULL,
            status TEXT NOT NULL,
            mutual_streak INTEGER NOT NULL DEFAULT 0,
            last_mutual_date TEXT,
            created_at TEXT NOT NULL,
            UNIQUE(user_a, user_b)
        );",
        "CREATE TABLE IF NOT EXISTS friend_challenges (
            id TEXT PRIMARY KEY,
            sender_id TEXT NOT NULL,
            sender_name TEXT NOT NULL,
            recipient_id TEXT NOT NULL,
            recipient_name TEXT NOT NULL,
            kind TEXT NOT NULL,
            status TEXT NOT NULL,
            turn_user_id TEXT NOT NULL,
            mission_json TEXT NOT NULL,
            punishment_json TEXT NOT NULL,
            deadline_minutes INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            accepted_at TEXT,
            expires_at TEXT,
            completed_at TEXT,
            sender_elapsed_ms INTEGER,
            recipient_elapsed_ms INTEGER,
            sender_failed INTEGER NOT NULL DEFAULT 0,
            recipient_failed INTEGER NOT NULL DEFAULT 0,
            winner_id TEXT,
            reverse_available INTEGER NOT NULL DEFAULT 0,
            reverse_used INTEGER NOT NULL DEFAULT 0,
            parent_challenge_id TEXT,
            note TEXT
        );",
        "CREATE TABLE IF NOT EXISTS activity_feed (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            username TEXT NOT NULL,
            display_name TEXT NOT NULL,
            kind TEXT NOT NULL,
            summary TEXT NOT NULL,
            reps_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );",
        "CREATE TABLE IF NOT EXISTS activity_reactions (
            activity_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            reaction TEXT NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (activity_id, user_id)
        );",
    ];

    for sql in stmts {
        sqlx::query(sql).execute(pool).await?;
    }

    let alter_stmts = [
        "ALTER TABLE users ADD COLUMN friend_code TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE users ADD COLUMN active_start_hour INTEGER NOT NULL DEFAULT 8;",
        "ALTER TABLE users ADD COLUMN active_end_hour INTEGER NOT NULL DEFAULT 22;",
        "ALTER TABLE users ADD COLUMN tz_offset_minutes INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE users ADD COLUMN stats_json TEXT NOT NULL DEFAULT '{}';",
    ];
    for sql in alter_stmts {
        let _ = sqlx::query(sql).execute(pool).await;
    }

    Ok(())
}

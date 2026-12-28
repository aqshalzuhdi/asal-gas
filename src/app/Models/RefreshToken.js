class RefreshToken extends Model {
    constructor() {
        super();
        this.table = "refresh_tokens";
        this.primaryKey = "id";
        this.timestamps = true;
        this.softDeletes = false;

        this.guarded = ["id"];

        this.fillable = [
            "user_id",
            "token_hash",
            "access_token_hash",
            "device_name",
            "expires_at",
            "access_expires_at",
            "last_used_at",
            "revoked_at"
        ];

        this.hidden = [
            "token_hash",
            "access_token_hash"
        ];

        this.casts = {};
    }
}

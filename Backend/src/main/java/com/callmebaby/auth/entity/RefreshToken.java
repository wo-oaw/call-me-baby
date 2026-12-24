package com.callmebaby.auth.entity;

import java.time.Instant;
import java.util.UUID;

import com.callmebaby.parent.entity.Parent;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "refresh_tokens", uniqueConstraints = @UniqueConstraint(
        name = "UK_refresh_tokens_token_hash",
        columnNames = "token_hash"
))
public class RefreshToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "parent_id", nullable = false)
    private Parent parent;

    @Column(name = "token_hash", nullable = false, length = 255)
    private String tokenHash;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "token_family", nullable = false, length = 36)
    private String tokenFamily;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Column(name = "replaced_by_token_hash", length = 255)
    private String replacedByTokenHash;

    private RefreshToken(Parent parent, String tokenHash, Instant expiresAt, String tokenFamily) {
        this.parent = parent;
        this.tokenHash = tokenHash;
        this.expiresAt = expiresAt;
        this.tokenFamily = tokenFamily;
    }

    public static RefreshToken create(Parent parent, String tokenHash, Instant expiresAt) {
        return create(parent, tokenHash, expiresAt, UUID.randomUUID().toString());
    }

    public static RefreshToken create(Parent parent, String tokenHash, Instant expiresAt, String tokenFamily) {
        return new RefreshToken(parent, tokenHash, expiresAt, tokenFamily);
    }

    public boolean isRevoked() {
        return revokedAt != null;
    }

    public boolean isExpired(Instant now) {
        return !expiresAt.isAfter(now);
    }

    public void revoke(Instant revokedAt, String replacedByTokenHash) {
        if (this.revokedAt != null) {
            return;
        }
        this.revokedAt = revokedAt;
        this.replacedByTokenHash = replacedByTokenHash;
    }

}

package com.callmebaby.social.entity;

import com.callmebaby.parent.entity.Parent;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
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
@Table(name = "social_accounts", uniqueConstraints = {
        @UniqueConstraint(
                name = "UK_social_accounts_provider_user",
                columnNames = {"provider", "provider_user_id"}
        ),
        @UniqueConstraint(
                name = "UK_social_accounts_parent_provider",
                columnNames = {"parent_id", "provider"}
        )
})
public class SocialAccount {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "parent_id", nullable = false)
    private Parent parent;

    @Enumerated(EnumType.STRING)
    @Column(name = "provider", nullable = false, length = 10)
    private OAuthProvider provider;

    @Column(name = "provider_user_id", nullable = false, length = 255)
    private String providerUserId;

    private SocialAccount(Parent parent, OAuthProvider provider, String providerUserId) {
        this.parent = parent;
        this.provider = provider;
        this.providerUserId = providerUserId;
    }

    public static SocialAccount create(Parent parent, OAuthProvider provider, String providerUserId) {
        return new SocialAccount(parent, provider, providerUserId);
    }

}

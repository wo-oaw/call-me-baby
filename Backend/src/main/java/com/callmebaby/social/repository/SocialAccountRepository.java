package com.callmebaby.social.repository;

import java.util.Optional;

import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.entity.SocialAccount;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SocialAccountRepository extends JpaRepository<SocialAccount, Integer> {

    Optional<SocialAccount> findByProviderAndProviderUserId(
            OAuthProvider provider,
            String providerUserId
    );

    Optional<SocialAccount> findFirstByParent_IdOrderByIdAsc(Integer parentId);

    void deleteAllByParent_Id(Integer parentId);
}

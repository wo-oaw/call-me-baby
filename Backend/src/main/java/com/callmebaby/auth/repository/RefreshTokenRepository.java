package com.callmebaby.auth.repository;

import java.util.List;
import java.util.Optional;

import com.callmebaby.auth.entity.RefreshToken;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Integer> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select refreshToken from RefreshToken refreshToken where refreshToken.tokenHash = :tokenHash")
    Optional<RefreshToken> findByTokenHashForUpdate(@Param("tokenHash") String tokenHash);

    List<RefreshToken> findAllByTokenFamilyAndRevokedAtIsNull(String tokenFamily);

    List<RefreshToken> findAllByParent_IdAndRevokedAtIsNull(Integer parentId);

    void deleteByTokenHash(String tokenHash);

    void deleteAllByParent_Id(Integer parentId);
}

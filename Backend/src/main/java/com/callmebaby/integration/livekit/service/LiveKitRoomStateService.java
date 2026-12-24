package com.callmebaby.integration.livekit.service;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Optional;
import java.util.OptionalInt;

import com.callmebaby.callroom.service.CallRoomNamingPolicy;
import com.callmebaby.integration.livekit.config.LiveKitProperties;
import io.livekit.server.RoomServiceClient;
import livekit.LivekitModels;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import retrofit2.Response;

/**
 * Reads the current participant state from LiveKit's server API.
 *
 * An empty OptionalInt means that LiveKit could not be queried. Callers must
 * leave the database state untouched in that case; a failed health check must
 * never be interpreted as an empty room.
 */
@Service
public class LiveKitRoomStateService {
    private static final Logger log = LoggerFactory.getLogger(LiveKitRoomStateService.class);

    private final RoomServiceClient roomServiceClient;
    private final CallRoomNamingPolicy namingPolicy;

    public LiveKitRoomStateService(
            LiveKitProperties properties,
            CallRoomNamingPolicy namingPolicy
    ) {
        this.roomServiceClient = createClientIfConfigured(properties);
        this.namingPolicy = namingPolicy;
    }

    public OptionalInt findParticipantCount(Integer callRoomId) {
        if (roomServiceClient == null) {
            return OptionalInt.empty();
        }

        String roomName = namingPolicy.liveKitRoomName(callRoomId);
        try {
            Response<List<LivekitModels.ParticipantInfo>> response =
                    roomServiceClient.listParticipants(roomName).execute();
            if (response.isSuccessful() && response.body() != null) {
                return OptionalInt.of(response.body().size());
            }
            // LiveKit removes an empty room. A 404 therefore means that there
            // are no currently connected participants, which is safe to use
            // for orphan reconciliation.
            if (response.code() == 404) {
                return OptionalInt.of(0);
            }
            log.warn("LiveKit participant lookup failed: room={}, status={}", roomName, response.code());
            return OptionalInt.empty();
        } catch (IOException | RuntimeException exception) {
            log.warn("LiveKit participant lookup unavailable: room={}", roomName, exception);
            return OptionalInt.empty();
        }
    }

    /**
     * Returns the current LiveKit answer for one identity. An empty Optional
     * means the LiveKit API could not be queried, so callers must keep the
     * conservative Redis answer in that case.
     */
    public Optional<Boolean> isParticipantPresent(Integer callRoomId, String participantIdentity) {
        if (roomServiceClient == null || participantIdentity == null || participantIdentity.isBlank()) {
            return Optional.empty();
        }

        String roomName = namingPolicy.liveKitRoomName(callRoomId);
        try {
            Response<List<LivekitModels.ParticipantInfo>> response =
                    roomServiceClient.listParticipants(roomName).execute();
            if (response.isSuccessful() && response.body() != null) {
                return Optional.of(response.body().stream()
                        .anyMatch(participant -> participantIdentity.equals(participant.getIdentity())));
            }
            if (response.code() == 404) {
                return Optional.of(false);
            }
            log.warn("LiveKit participant identity lookup failed: room={}, status={}", roomName, response.code());
            return Optional.empty();
        } catch (IOException | RuntimeException exception) {
            log.warn("LiveKit participant identity lookup unavailable: room={}", roomName, exception);
            return Optional.empty();
        }
    }

    private RoomServiceClient createClientIfConfigured(LiveKitProperties properties) {
        if (properties.url().isBlank()
                || properties.apiKey().isBlank()
                || properties.apiSecret().isBlank()) {
            log.warn("LiveKit room reconciliation disabled because server settings are incomplete");
            return null;
        }

        String apiUrl = properties.apiUrl().isBlank() ? properties.url() : properties.apiUrl();
        return RoomServiceClient.createClient(toHttpBaseUrl(apiUrl), properties.apiKey(), properties.apiSecret());
    }

    private String toHttpBaseUrl(String liveKitUrl) {
        URI uri = URI.create(liveKitUrl.trim());
        String scheme = switch (uri.getScheme()) {
            case "ws" -> "http";
            case "wss" -> "https";
            case "http", "https" -> uri.getScheme();
            default -> throw new IllegalArgumentException("Unsupported LiveKit URL scheme: " + uri.getScheme());
        };
        try {
            return new URI(
                    scheme,
                    uri.getUserInfo(),
                    uri.getHost(),
                    uri.getPort(),
                    uri.getPath() == null || uri.getPath().isBlank() ? "/" : uri.getPath() + (uri.getPath().endsWith("/") ? "" : "/"),
                    null,
                    null
            ).toString();
        } catch (Exception exception) {
            throw new IllegalArgumentException("Invalid LiveKit URL: " + liveKitUrl, exception);
        }
    }
}

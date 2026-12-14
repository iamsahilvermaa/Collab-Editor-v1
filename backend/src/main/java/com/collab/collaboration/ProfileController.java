package com.collab.collaboration;

import com.collab.auth.AuthUser;
import com.collab.document.DocumentNotFoundException;
import com.collab.document.DocumentService;
import com.collab.document.InvalidShareException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/profiles")
public class ProfileController {
  public record Profile(UUID id, String displayName, String bio, String avatar) {}

  public record Update(
      @NotBlank @Size(min = 2, max = 50) String displayName,
      @Size(max = 500) String bio,
      @Size(max = 350000) String avatar) {}

  private final JdbcTemplate db;
  private final DocumentService documents;

  public ProfileController(JdbcTemplate db, DocumentService documents) {
    this.db = db;
    this.documents = documents;
  }

  private static Profile read(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
    byte[] picture = rs.getBytes("avatar");
    return new Profile(
        rs.getObject("id", UUID.class),
        rs.getString("display_name"),
        rs.getString("bio"),
        picture == null
            ? null
            : "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(picture));
  }

  private static final String BASE =
      "SELECT u.id,u.display_name,coalesce(p.bio,'') AS bio,p.avatar FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id ";

  @GetMapping("/me")
  public Profile me(@AuthenticationPrincipal AuthUser user) {
    return db.queryForObject(BASE + "WHERE u.id=?", ProfileController::read, user.id());
  }

  @PutMapping("/me")
  @Transactional
  public Profile save(@AuthenticationPrincipal AuthUser user, @Valid @RequestBody Update request) {
    if (request.displayName().trim().length() < 2)
      throw new InvalidShareException("Display name needs at least two characters");
    byte[] avatar = decodeAvatar(request.avatar());
    db.update(
        "UPDATE users SET display_name=? WHERE id=?", request.displayName().trim(), user.id());
    db.update(
        "INSERT INTO user_profiles(user_id,bio,avatar) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET bio=excluded.bio,avatar=excluded.avatar,updated_at=now()",
        user.id(),
        request.bio() == null ? "" : request.bio().trim(),
        avatar);
    return me(user);
  }

  @GetMapping("/document/{id}")
  public List<Profile> participants(@AuthenticationPrincipal AuthUser user, @PathVariable UUID id) {
    if (documents.findAccess(user.id(), id).isEmpty()) throw new DocumentNotFoundException();
    return db.query(
        BASE
            + "WHERE u.id IN (SELECT owner_id FROM documents WHERE id=? AND deleted_at IS NULL UNION SELECT user_id FROM document_members WHERE document_id=?) ORDER BY u.id LIMIT 100",
        ProfileController::read,
        id,
        id);
  }

  // Never store arbitrary HTML, SVG or externally hosted images. Decode and re-encode raster bytes.
  static byte[] decodeAvatar(String value) {
    if (value == null || value.isBlank()) return null;
    try {
      if (!value.startsWith("data:image/jpeg;base64,")
          && !value.startsWith("data:image/png;base64,")) throw new IllegalArgumentException();
      byte[] raw = Base64.getDecoder().decode(value.substring(value.indexOf(',') + 1));
      if (raw.length > 262144) throw new IllegalArgumentException();
      try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(raw))) {
        var readers = ImageIO.getImageReaders(stream);
        if (!readers.hasNext()) throw new IllegalArgumentException();
        var reader = readers.next();
        try {
          reader.setInput(stream, true, true);
          int w = reader.getWidth(0), h = reader.getHeight(0);
          if (w < 1 || h < 1 || w > 2048 || h > 2048) throw new IllegalArgumentException();
          var input = reader.read(0);
          double scale = Math.min(1, 256.0 / Math.max(w, h));
          var image =
              new BufferedImage(
                  Math.max(1, (int) (w * scale)),
                  Math.max(1, (int) (h * scale)),
                  BufferedImage.TYPE_INT_RGB);
          Graphics2D g = image.createGraphics();
          try {
            g.setColor(java.awt.Color.WHITE);
            g.fillRect(0, 0, image.getWidth(), image.getHeight());
            g.setRenderingHint(
                RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(input, 0, 0, image.getWidth(), image.getHeight(), null);
          } finally {
            g.dispose();
          }
          var out = new ByteArrayOutputStream();
          if (!ImageIO.write(image, "jpg", out) || out.size() > 262144)
            throw new IllegalArgumentException();
          return out.toByteArray();
        } finally {
          reader.dispose();
        }
      }
    } catch (Exception e) {
      throw new InvalidShareException(
          "Choose a valid PNG or JPEG profile picture under 256 KB after resizing");
    }
  }
}

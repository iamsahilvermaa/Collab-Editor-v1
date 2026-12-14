package com.collab.collaboration;

import static org.junit.jupiter.api.Assertions.*;

import com.collab.document.InvalidShareException;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Base64;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class ProfileImageTest {
  @Test
  void rejectsSvgAndMalformedRaster() {
    assertThrows(
        InvalidShareException.class,
        () -> ProfileController.decodeAvatar("data:image/svg+xml;base64,PHN2Zz4="));
    assertThrows(
        InvalidShareException.class,
        () -> ProfileController.decodeAvatar("data:image/png;base64,YmFk"));
  }

  @Test
  void normalizesAvatarAndCanRemoveIt() throws Exception {
    var input = new BufferedImage(512, 256, BufferedImage.TYPE_INT_RGB);
    var out = new ByteArrayOutputStream();
    ImageIO.write(input, "png", out);
    byte[] bytes =
        ProfileController.decodeAvatar(
            "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray()));
    var decoded = ImageIO.read(new ByteArrayInputStream(bytes));
    assertEquals(256, decoded.getWidth());
    assertEquals(128, decoded.getHeight());
    assertNull(ProfileController.decodeAvatar(null));
  }
}

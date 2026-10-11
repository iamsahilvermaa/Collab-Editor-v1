package com.collab.ws;

import com.collab.ot.InvalidOpException;
import com.collab.ot.Op;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.List;

/**
 * JSON <-> Op. Client ka input yahin validate hota hai (size limits, types), taaki OT core ko sirf
 * saaf ops milein.
 *
 * <p>Format: {"type":"insert","pos":3,"text":"hi"} | {"type":"delete","pos":3,"len":2}
 */
final class OpCodec {

  static final int MAX_OPS_PER_MESSAGE = 100;
  static final int MAX_INSERT_LENGTH = 10_000;

  private OpCodec() {}

  static List<Op> parse(JsonNode ops) {
    if (ops == null || !ops.isArray() || ops.isEmpty() || ops.size() > MAX_OPS_PER_MESSAGE) {
      throw new InvalidOpException("ops 1 se " + MAX_OPS_PER_MESSAGE + " ki array honi chahiye");
    }
    List<Op> out = new ArrayList<>(ops.size());
    for (JsonNode n : ops) {
      String type = n.path("type").asText("");
      switch (type) {
        case "insert" -> {
          JsonNode text = n.get("text");
          if (!n.path("pos").isInt() || text == null || !text.isTextual()) {
            throw new InvalidOpException("insert ko int pos aur string text chahiye");
          }
          if (text.asText().length() > MAX_INSERT_LENGTH) {
            throw new InvalidOpException("insert ka text bahut bada hai");
          }
          out.add(new Op.Insert(n.get("pos").asInt(), text.asText()));
        }
        case "delete" -> {
          if (!n.path("pos").isInt() || !n.path("len").isInt()) {
            throw new InvalidOpException("delete ko int pos aur int len chahiye");
          }
          out.add(new Op.Delete(n.get("pos").asInt(), n.get("len").asInt()));
        }
        default -> throw new InvalidOpException("op type galat hai: " + type);
      }
    }
    return out;
  }

  static ArrayNode toJson(ObjectMapper mapper, List<Op> ops) {
    ArrayNode arr = mapper.createArrayNode();
    for (Op op : ops) {
      ObjectNode n = arr.addObject();
      if (op instanceof Op.Insert ins) {
        n.put("type", "insert").put("pos", ins.pos()).put("text", ins.text());
      } else if (op instanceof Op.Delete del) {
        n.put("type", "delete").put("pos", del.pos()).put("len", del.len());
      }
    }
    return arr;
  }
}

"""Parser regression tests based on Apache Kafka 4.0 ConsumerGroupCommand."""
import unittest

from kubernetes_recovery import GROUP, TOPIC, parse_members

HEADER = "GROUP CONSUMER-ID HOST CLIENT-ID #PARTITIONS CURRENT-EPOCH CURRENT-ASSIGNMENT TARGET-EPOCH TARGET-ASSIGNMENT"


def row(member, host, count, assignment, target="-"):
    return f"{GROUP} {member} /{host} client {count} - {assignment} - {target}"


class MemberParsingTest(unittest.TestCase):
    def test_single_classic_consumer(self):
        output = HEADER + "\n" + row("consumer-1", "10.244.0.4", 3, TOPIC + ":0,1,2")
        self.assertEqual(parse_members(output), {
            "consumer-1": {"host": "10.244.0.4", "partitions": [0, 1, 2]},
        })

    def test_three_consumers_and_target_assignment(self):
        output = "\n".join([HEADER, *[
            row(f"consumer-{p}", f"10.244.0.{p+4}", 1, TOPIC + f":{p}", TOPIC + ":0,1,2")
            for p in range(3)
        ]])
        self.assertEqual([m["partitions"] for m in parse_members(output).values()], [[0], [1], [2]])

    def test_optional_group_instance_id(self):
        header = HEADER.replace("CONSUMER-ID", "CONSUMER-ID GROUP-INSTANCE-ID")
        output = header + "\n" + row("consumer-1 instance-1", "10.244.0.4", 2, TOPIC + ":2,0")
        self.assertEqual(parse_members(output)["consumer-1"]["partitions"], [0, 2])

    def test_unassigned_member(self):
        output = HEADER + "\n" + row("consumer-1", "10.244.0.4", 0, "-")
        self.assertEqual(parse_members(output)["consumer-1"]["partitions"], [])

    def test_rejects_invalid_assignments(self):
        for count, assignment in [(3, TOPIC + ":0,1"), (2, TOPIC + ":0,0"),
                                  (1, "unknown:0"), (1, TOPIC + "(0)"),
                                  (1, TOPIC + ":x")]:
            with self.subTest(assignment=assignment):
                self.assertEqual(parse_members(HEADER + "\n" + row("consumer-1", "10.244.0.4", count, assignment)), {})

    def test_rejects_unexpected_header(self):
        self.assertEqual(parse_members("GROUP CONSUMER-ID HOST CLIENT-ID #PARTITIONS ASSIGNMENT\n"
                                       + row("consumer-1", "10.244.0.4", 3, TOPIC + ":0,1,2")), {})


if __name__ == "__main__":
    unittest.main()

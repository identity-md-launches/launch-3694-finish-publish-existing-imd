// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ImdChristmasTreeV2 as Tree} from "../../src/v2/ImdChristmasTreeV2.sol";

contract ForceEther {
    constructor(address payable target) payable {
        selfdestruct(target);
    }
}

contract ClaimReceiver {
    enum Mode {
        Reject,
        Bubble,
        Catch
    }

    Tree private immutable tree;
    Mode private mode;
    uint256 public received;

    constructor(Tree target) {
        tree = target;
    }

    function withdraw(Mode nextMode) external {
        mode = nextMode;
        tree.claim();
    }

    receive() external payable {
        if (mode == Mode.Reject) revert();
        if (mode == Mode.Bubble) tree.claim();

        // Both repeated withdrawal and other state mutations must reject callback entry.
        (bool claimed, bytes memory claimError) = address(tree).call(abi.encodeCall(Tree.claim, ()));
        (bool entered, bytes memory entryError) = address(tree).call(abi.encodeCall(Tree.submitWish, ("callback")));
        require(!claimed && bytes4(claimError) == Tree.Reentrant.selector);
        require(!entered && bytes4(entryError) == Tree.Reentrant.selector);
        received += msg.value;
    }
}

contract ImdChristmasTreeV2Test is Test {
    // Synthetic local fixtures only. These addresses, timings, digests and shares are not deployment terms.
    uint256 private constant WINDOW = 7 days;
    address private constant JUDGE = address(0x101);
    address private constant ALICE = address(0x102);
    address private constant BOB = address(0x103);

    Tree private tree;
    uint256 private end;

    function setUp() public {
        tree = new Tree(address(this));
        end = block.timestamp + 1 days;
        vm.deal(ALICE, 1 ether);
        vm.deal(BOB, 1 ether);
    }

    receive() external payable {}

    function configureWithoutRule() private {
        tree.setDeadline(end);
        tree.setJudge(JUDGE);
        tree.setSettlementWindow(WINDOW);
        uint16[10] memory shares;
        for (uint256 i; i < 10; ++i) {
            shares[i] = 1_000;
        }
        tree.setWinnerSharesBps(shares);
        tree.setJudgingPolicy(sha256("synthetic policy"), "");
        tree.setSlotData(1, sha256("synthetic slots"));
    }

    function open(Tree.FailureRule rule) private {
        configureWithoutRule();
        tree.setFailureRule(rule);
        tree.freezeTerms();
        tree.launch();
    }

    function buy(address buyer, uint16 slot, string memory wish, address referrer) private {
        vm.prank(buyer);
        tree.buy{value: 0.001 ether}(slot, 1, 0, wish, referrer);
    }

    function freeWishes(uint256 count) private returns (uint256[10] memory ids) {
        for (uint256 i; i < count; ++i) {
            vm.prank(address(uint160(0x200 + i)));
            tree.submitWish("synthetic free wish");
            ids[i] = i;
        }
    }

    function assertReserve(uint256 expectedGift, uint256 expectedPull) private view {
        (uint256 gift, uint256 pull, uint256 total) = tree.reserveLiabilities();
        assertEq(gift, expectedGift);
        assertEq(pull, expectedPull);
        assertEq(total, gift + pull);
        assertEq(address(tree).balance, total);
    }

    function testFreezeRequiresExplicitRuleAndSeparateLaunch() public {
        configureWithoutRule();
        assertFalse(tree.failureRuleConfigured());
        assertEq(uint8(tree.failureRule()), 0);
        assertFalse(tree.termsFrozen());
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.freezeTerms();
        vm.expectRevert(Tree.UnsupportedFailureRule.selector);
        tree.setFailureRule(Tree.FailureRule.KeepOpen);

        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        assertTrue(tree.failureRuleConfigured());
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.launch();

        tree.freezeTerms();
        assertTrue(tree.termsFrozen());
        assertFalse(tree.launched());
        vm.expectRevert(Tree.NotOpen.selector);
        tree.submitWish("closed");
        vm.expectRevert(Tree.NotOpen.selector);
        buy(ALICE, 0, "", address(0));
        vm.warp(end);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.launch();
        assertFalse(tree.refundsAvailable());
    }

    function testUnauthorizedEditsFreezeAndLaunch() public {
        vm.startPrank(ALICE);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.freezeTerms();
        vm.stopPrank();

        configureWithoutRule();
        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        tree.freezeTerms();
        vm.prank(ALICE);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.launch();
    }

    function testFrozenTermsAndJudgeIndependenceSurviveOwnershipTransfer() public {
        configureWithoutRule();
        tree.setFailureRule(Tree.FailureRule.RefundBuyers);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.transferOwnership(JUDGE);
        tree.transferOwnership(ALICE);
        tree.freezeTerms();

        vm.expectRevert(Tree.InvalidConfiguration.selector);
        tree.transferOwnership(JUDGE);
        vm.prank(ALICE);
        tree.acceptOwnership();
        assertEq(tree.feeBeneficiary(), address(this));

        bytes32 replacement = sha256("replacement");
        vm.startPrank(ALICE);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setDeadline(end + 1);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setJudge(BOB);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setSettlementWindow(1);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setFailureRule(Tree.FailureRule.RefundAtSettlementEnd);
        vm.expectRevert(Tree.Frozen.selector);
        tree.setJudgingPolicy(replacement, "");
        vm.expectRevert(Tree.Frozen.selector);
        tree.setSlotData(2, replacement);
        uint16[10] memory shares;
        vm.expectRevert(Tree.Frozen.selector);
        tree.setWinnerSharesBps(shares);
        vm.expectRevert(Tree.Frozen.selector);
        tree.freezeTerms();
        tree.launch();
        vm.stopPrank();

        buy(BOB, 0, "", address(0));
        assertEq(tree.claimable(address(this)), 0.00015 ether);
        assertEq(tree.claimable(ALICE), 0);
    }

    function testJudgeCannotAcquireDraftOwnershipOrBeSelectedFromOwnerRoles() public {
        address initialOwner = 0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9;
        Tree draft = new Tree(initialOwner);
        assertEq(draft.owner(), initialOwner);
        assertEq(draft.feeBeneficiary(), initialOwner);
        vm.startPrank(initialOwner);
        draft.transferOwnership(ALICE);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        draft.setJudge(ALICE);
        draft.setJudge(JUDGE);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        draft.transferOwnership(JUDGE);
        vm.stopPrank();
        vm.prank(JUDGE);
        vm.expectRevert(Tree.Unauthorized.selector);
        draft.acceptOwnership();
        assertEq(draft.pendingOwner(), ALICE);

        vm.startPrank(ALICE);
        draft.acceptOwnership();
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        draft.setJudge(ALICE);
        vm.expectRevert(Tree.InvalidConfiguration.selector);
        draft.setJudge(initialOwner);
        // The owner can change a draft judge before nominating the former judge.
        draft.setJudge(BOB);
        draft.transferOwnership(JUDGE);
        vm.stopPrank();
        vm.prank(JUDGE);
        draft.acceptOwnership();
        assertEq(draft.owner(), JUDGE);
        assertEq(draft.judge(), BOB);
        assertEq(draft.feeBeneficiary(), initialOwner);
    }

    function testClaimFailureIsAtomicAndCaughtReentryPaysExactlyOnce() public {
        open(Tree.FailureRule.RefundBuyers);
        ClaimReceiver receiver = new ClaimReceiver(tree);
        vm.deal(address(receiver), 1 ether);
        buy(address(receiver), 0, "", address(0));
        buy(ALICE, 1, "", address(receiver));
        uint256 credit = 0.00025 ether;
        uint256 pulled = credit + 0.0003 ether;
        uint256 gifts = 0.00145 ether;

        vm.expectRevert(Tree.TransferFailed.selector);
        receiver.withdraw(ClaimReceiver.Mode.Reject);
        assertReserve(gifts, pulled);
        assertEq(tree.claimable(address(receiver)), credit);
        vm.expectRevert(Tree.TransferFailed.selector);
        receiver.withdraw(ClaimReceiver.Mode.Bubble);
        assertReserve(gifts, pulled);
        assertEq(tree.claimable(address(receiver)), credit);
        assertEq(receiver.received(), 0);

        receiver.withdraw(ClaimReceiver.Mode.Catch);
        assertReserve(gifts, pulled - credit);
        assertEq(receiver.received(), credit);
        assertEq(tree.wishCount(), 0);
        vm.expectRevert(Tree.NothingToClaim.selector);
        receiver.withdraw(ClaimReceiver.Mode.Catch);
    }

    function testSettlementRoundingValidationAndSurplus() public {
        configureWithoutRule();
        uint16[10] memory shares;
        shares[0] = 3333;
        shares[1] = 3333;
        shares[7] = 3334;
        tree.setWinnerSharesBps(shares);
        tree.setFailureRule(Tree.FailureRule.RefundAtSettlementEnd);
        tree.freezeTerms();
        tree.launch();
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 9999, "paid wish", address(0));
        uint256 gift = 0.00085 ether;
        uint256 surplus = 7 wei;
        vm.deal(address(this), surplus);
        new ForceEther{value: surplus}(payable(address(tree)));
        assertEq(address(tree).balance, 0.001 ether + surplus);

        vm.prank(ALICE);
        vm.expectRevert(Tree.InvalidSlot.selector);
        tree.buy{value: 0.001 ether}(10_000, 1, 0, "", address(0));
        vm.warp(end - 1);
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.warp(end);
        vm.prank(BOB);
        vm.expectRevert(Tree.NotOpen.selector);
        tree.submitWish("too late");
        vm.expectRevert(Tree.NotOpen.selector);
        buy(BOB, 0, "", address(0));

        ids[9] = 11;
        vm.prank(JUDGE);
        vm.expectRevert(Tree.InvalidWishId.selector);
        tree.settle(ids);
        ids[9] = 8;
        vm.prank(JUDGE);
        vm.expectRevert(Tree.DuplicateWish.selector);
        tree.settle(ids);
        assertEq(tree.treasury(), gift);
        ids[9] = 9;
        vm.prank(JUDGE);
        tree.settle(ids);

        // A wei-level remainder cannot occur with the current prices and basis points.
        uint256 firstShare = gift * 3333 / 10_000;
        assertEq(tree.claimable(address(0x200)), firstShare);
        assertEq(tree.claimable(address(0x201)), firstShare);
        assertEq(tree.claimable(address(0x207)), gift - 2 * firstShare);
        assertEq(tree.claimable(address(0x208)), 0);
        assertEq(tree.claimable(address(0x209)), 0);
        assertEq(tree.treasury(), 0);
        assertEq(tree.totalClaimable(), 0.001 ether);
        assertEq(address(tree).balance - tree.totalClaimable(), surplus);
        assertEq(tree.wishesPage(9, 2)[1].author, ALICE);
        assertEq(tree.ornamentsPage(0, 1)[0].slot, 9999);
    }

    function testLegacyEntryShortfallAndExactPerBuyerRefunds() public {
        open(Tree.FailureRule.RefundBuyers);
        buy(ALICE, 0, "paid wish", address(0));
        buy(BOB, 1, "", ALICE);
        buy(BOB, 2, "", BOB);
        vm.expectRevert(Tree.SlotTaken.selector);
        buy(ALICE, 1, "", address(0));
        assertEq(tree.wishCount(), 1);
        assertEq(tree.claimable(ALICE), 0.00025 ether);
        assertEq(tree.claimable(address(this)), 0.00045 ether);
        assertReserve(0.0023 ether, 0.0007 ether);

        vm.warp(end - 1);
        assertEq(tree.refundableAmount(BOB), 0);
        vm.warp(end);
        assertEq(tree.refundableAmount(ALICE), 0.00085 ether);
        assertEq(tree.refundableAmount(BOB), 0.00145 ether);
        vm.prank(BOB);
        tree.refund();
        assertEq(tree.claimable(BOB), 0.00145 ether);
        assertEq(tree.refundableAmount(BOB), 0);
        vm.prank(BOB);
        vm.expectRevert(Tree.NothingToClaim.selector);
        tree.refund();
        assertReserve(0.00085 ether, 0.00215 ether);
        vm.prank(BOB);
        tree.claim();
        assertReserve(0.00085 ether, 0.0007 ether);
        vm.prank(ALICE);
        tree.refund();
        assertEq(tree.claimable(ALICE), 0.0011 ether);
        assertReserve(0, 0.00155 ether);
    }

    function testDeferredEntryShortfallWaitsForTimeout() public {
        open(Tree.FailureRule.RefundAtSettlementEnd);
        buy(ALICE, 0, "", address(0));
        uint256[10] memory ids = freeWishes(9);

        vm.warp(end);
        assertFalse(tree.refundsAvailable());
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.warp(end + WINDOW - 1);
        vm.prank(ALICE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.refund();
        vm.warp(end + WINDOW);
        assertEq(tree.refundableAmount(ALICE), 0.00085 ether);
    }

    function testLegacyJudgeShortfallOpensRefundsImmediately() public {
        checkJudgeShortfall(Tree.FailureRule.RefundBuyers, true);
    }

    function testDeferredJudgeShortfallClosesSettlementButRefundsWait() public {
        checkJudgeShortfall(Tree.FailureRule.RefundAtSettlementEnd, false);
    }

    function checkJudgeShortfall(Tree.FailureRule rule, bool immediate) private {
        open(rule);
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 0, "", address(0));

        vm.warp(end - 1);
        vm.prank(JUDGE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.declareShortfall();
        vm.warp(end);
        vm.prank(BOB);
        vm.expectRevert(Tree.Unauthorized.selector);
        tree.declareShortfall();
        vm.prank(JUDGE);
        tree.declareShortfall();
        assertTrue(tree.shortfallDeclared());
        assertEq(tree.refundsAvailable(), immediate);
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.warp(end + WINDOW - 1);
        assertEq(tree.refundsAvailable(), immediate);
        vm.warp(end + WINDOW);
        vm.prank(ALICE);
        tree.refund();
        assertEq(uint256(tree.outcome()), uint256(Tree.Outcome.Refunding));
        assertReserve(0, 0.001 ether);
    }

    function testLegacyTimeoutDisablesSettlement() public {
        checkTimeout(Tree.FailureRule.RefundBuyers);
    }

    function testDeferredTimeoutDisablesSettlement() public {
        checkTimeout(Tree.FailureRule.RefundAtSettlementEnd);
    }

    function checkTimeout(Tree.FailureRule rule) private {
        open(rule);
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 0, "", address(0));
        vm.warp(end + WINDOW - 1);
        assertFalse(tree.refundsAvailable());
        vm.warp(end + WINDOW);
        assertTrue(tree.refundsAvailable());
        vm.prank(JUDGE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.declareShortfall();
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        vm.prank(ALICE);
        tree.refund();
        vm.prank(JUDGE);
        vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        assertReserve(0, 0.001 ether);
    }

    function testLegacySettlementExcludesRefunds() public {
        checkSettlement(Tree.FailureRule.RefundBuyers);
    }

    function testDeferredSettlementExcludesRefunds() public {
        checkSettlement(Tree.FailureRule.RefundAtSettlementEnd);
    }

    function checkSettlement(Tree.FailureRule rule) private {
        open(rule);
        uint256[10] memory ids = freeWishes(10);
        buy(ALICE, 0, "paid wish", address(0));
        vm.warp(end + WINDOW - 1);
        vm.prank(JUDGE);
        tree.settle(ids);
        assertEq(uint256(tree.outcome()), uint256(Tree.Outcome.Settled));
        assertEq(tree.claimable(address(0x200)), 0.000085 ether);
        assertEq(tree.treasuryContribution(ALICE), 0.00085 ether);
        assertReserve(0, 0.001 ether);
        vm.warp(end + WINDOW);
        assertFalse(tree.refundsAvailable());
        assertEq(tree.refundableAmount(ALICE), 0);
        vm.prank(ALICE);
        vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.refund();
        vm.prank(address(0x200));
        tree.claim();
        assertReserve(0, 0.000915 ether);
    }
}

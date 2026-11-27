package com.savoris;

import com.savoris.configuration.BootstrapDataSeeder;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.StaffRepository;
import com.savoris.security.PrimaryAssignmentSynchronizer;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class BootstrapDataSeederSecurityTest {

    @Test
    void refusesToSeedSharedAccountsWithAWeakOrMissingPassword() {
        BranchRepository branches = mock(BranchRepository.class);
        StaffRepository staff = mock(StaffRepository.class);
        PasswordEncoder encoder = mock(PasswordEncoder.class);
        PrimaryAssignmentSynchronizer synchronizer = mock(PrimaryAssignmentSynchronizer.class);
        BootstrapDataSeeder seeder = new BootstrapDataSeeder(branches, staff, encoder, synchronizer);

        ReflectionTestUtils.setField(seeder, "password", "short");

        assertThrows(IllegalStateException.class, () -> seeder.run(null));
        verifyNoInteractions(branches, staff, encoder, synchronizer);
    }
}
